ALTER TABLE public.player_state
  ADD COLUMN IF NOT EXISTS subtitle_text text,
  ADD COLUMN IF NOT EXISTS subtitle_name text,
  ADD COLUMN IF NOT EXISTS subtitle_offset double precision NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS subtitle_version integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS start_at timestamptz;

CREATE OR REPLACE FUNCTION public.sw_playback(_room uuid, _patch jsonb)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE p uuid := public.sw_member_id(_room); result jsonb; src text; ref text; pos double precision; off double precision; sub text; delay double precision;
BEGIN
  IF p IS NULL THEN RAISE EXCEPTION 'Room approval required' USING ERRCODE='42501'; END IF;
  IF _patch ? 'source_type' THEN
    src:=_patch->>'source_type'; ref:=_patch->>'source_ref';
    IF src NOT IN ('none','youtube','vimeo','file','upload','other') OR char_length(coalesce(ref,''))>4000 THEN RAISE EXCEPTION 'Invalid source'; END IF;
    IF src IN ('file','other') AND ref !~ '^https?://' THEN RAISE EXCEPTION 'Invalid link'; END IF;
    IF src='upload' AND (NOT public.sw_storage_access(ref) OR NOT EXISTS(SELECT 1 FROM storage.objects WHERE bucket_id='room-videos' AND name=ref)) THEN RAISE EXCEPTION 'Invalid room video' USING ERRCODE='42501'; END IF;
  END IF;
  IF _patch ? 'position_seconds' THEN
    pos:=(_patch->>'position_seconds')::double precision;
    IF pos IS NULL OR pos<0 OR NOT pos<'Infinity'::float8 THEN RAISE EXCEPTION 'Invalid position'; END IF;
  END IF;
  IF _patch ? 'subtitle_offset' THEN
    off:=(_patch->>'subtitle_offset')::double precision;
    IF off IS NULL OR off < -600 OR off > 600 THEN RAISE EXCEPTION 'Invalid subtitle offset'; END IF;
  END IF;
  IF _patch ? 'subtitle_text' THEN
    sub:=_patch->>'subtitle_text';
    IF char_length(coalesce(sub,'')) > 1000000 THEN RAISE EXCEPTION 'Subtitle too large'; END IF;
  END IF;
  IF _patch ? 'start_in' THEN
    delay:=(_patch->>'start_in')::double precision;
    IF delay IS NULL OR delay < 0 OR delay > 5 THEN RAISE EXCEPTION 'Invalid countdown'; END IF;
  END IF;
  UPDATE public.player_state SET
    source_type=CASE WHEN _patch ? 'source_type' THEN src ELSE source_type END,
    source_ref=CASE WHEN _patch ? 'source_type' THEN ref ELSE source_ref END,
    source_title=CASE WHEN _patch ? 'source_type' THEN left(_patch->>'source_title',300) ELSE source_title END,
    is_playing=CASE WHEN _patch ? 'is_playing' THEN (_patch->>'is_playing')::boolean ELSE is_playing END,
    position_seconds=CASE WHEN _patch ? 'position_seconds' THEN pos ELSE position_seconds END,
    subtitle_text=CASE WHEN _patch ? 'subtitle_text' THEN sub WHEN _patch ? 'source_type' THEN NULL ELSE subtitle_text END,
    subtitle_name=CASE WHEN _patch ? 'subtitle_text' THEN CASE WHEN sub IS NULL THEN NULL ELSE left(_patch->>'subtitle_name',200) END WHEN _patch ? 'source_type' THEN NULL ELSE subtitle_name END,
    subtitle_offset=CASE WHEN _patch ? 'subtitle_offset' THEN off WHEN _patch ? 'subtitle_text' OR _patch ? 'source_type' THEN 0 ELSE subtitle_offset END,
    subtitle_version=CASE WHEN _patch ? 'subtitle_text' OR (_patch ? 'source_type' AND subtitle_text IS NOT NULL) THEN subtitle_version+1 ELSE subtitle_version END,
    start_at=CASE WHEN _patch ? 'start_in' THEN now() + make_interval(secs => delay) WHEN _patch ? 'is_playing' OR _patch ? 'position_seconds' OR _patch ? 'source_type' THEN NULL ELSE start_at END,
    updated_by=p::text
  WHERE room_id=_room RETURNING to_jsonb(player_state.*) - 'subtitle_text' INTO result;
  RETURN result;
END $function$;

CREATE OR REPLACE FUNCTION public.sw_subtitle(_room uuid)
 RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE out text;
BEGIN
  IF public.sw_member_id(_room) IS NULL THEN RAISE EXCEPTION 'Room approval required' USING ERRCODE='42501'; END IF;
  SELECT subtitle_text INTO out FROM public.player_state WHERE room_id=_room;
  RETURN out;
END $function$;
REVOKE ALL ON FUNCTION public.sw_subtitle(uuid) FROM public;
GRANT EXECUTE ON FUNCTION public.sw_subtitle(uuid) TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.sw_snapshot(_code text)
 RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE r uuid; p uuid; s text; topic text; viewers jsonb; pending jsonb; playback jsonb; host boolean;
BEGIN
  SELECT id INTO r FROM public.rooms WHERE code=upper(_code);
  IF r IS NULL THEN RETURN jsonb_build_object('status','missing'); END IF;
  IF NOT EXISTS(SELECT 1 FROM public.room_event_credentials WHERE room_id=r) THEN RETURN jsonb_build_object('status','legacy'); END IF;
  SELECT c.participant_id, v.admission_status, v.is_host INTO p, s, host FROM public.room_access_credentials c JOIN public.participants v ON v.id=c.participant_id WHERE c.room_id=r AND c.key_hash=public.sw_key_hash();
  IF p IS NULL THEN RETURN jsonb_build_object('status','unknown'); END IF;
  IF s <> 'approved' THEN RETURN jsonb_build_object('status',s,'room_id',r,'member_id',p); END IF;
  SELECT e.topic INTO topic FROM public.room_event_credentials e WHERE e.room_id=r;
  SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'display_name',display_name,'color',color,'is_host',is_host,'last_seen_at',last_seen_at,'online', id=p OR last_seen_at > now()-interval '75 seconds') ORDER BY is_host DESC, created_at),'[]') INTO viewers FROM public.participants WHERE room_id=r AND admission_status='approved';
  IF host THEN
    SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'display_name',display_name) ORDER BY created_at),'[]') INTO pending FROM public.participants WHERE room_id=r AND admission_status='pending';
  ELSE pending := '[]'; END IF;
  SELECT to_jsonb(ps) - 'subtitle_text' INTO playback FROM public.player_state ps WHERE room_id=r;
  RETURN jsonb_build_object('status',s,'room_id',r,'member_id',p,'is_host',host,'topic',topic,'participants',viewers,'requests',pending,'state',playback,'server_time',now());
END $function$;