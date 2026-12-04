import { Captions, Minus, Plus, Trash2, Upload } from "lucide-react";
import { useEffect, useRef, useState, type RefObject } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import type { PlayerHandle } from "@/components/VideoStage";
import { useI18n } from "@/lib/i18n";
import { cueAt, decodeSubtitle, subtitleFileError, type Cue } from "@/lib/subtitles";

export type SubtitlePrefs = { show: boolean; size: 0 | 1 | 2 };
const PREFS_KEY = "syncwatch.subtitle_prefs";
export function loadPrefs(): SubtitlePrefs {
  try {
    const v = JSON.parse(localStorage.getItem(PREFS_KEY) ?? "") as Partial<SubtitlePrefs>;
    return { show: v.show !== false, size: v.size === 0 || v.size === 2 ? v.size : 1 };
  } catch {
    return { show: true, size: 1 };
  }
}
export function savePrefs(p: SubtitlePrefs) {
  localStorage.setItem(PREFS_KEY, JSON.stringify(p));
}

/** Compact menu: shared file + offset, personal on/off + size. */
export function SubtitleMenu({
  name,
  offset,
  prefs,
  onPrefs,
  onUpload,
  onRemove,
  onOffset,
}: {
  name: string | null;
  offset: number;
  prefs: SubtitlePrefs;
  onPrefs: (p: SubtitlePrefs) => void;
  onUpload: (text: string, name: string) => void;
  onRemove: () => void;
  onOffset: (v: number) => void;
}) {
  const { t } = useI18n();
  const input = useRef<HTMLInputElement>(null);
  const pick = async (file: File | undefined) => {
    if (!file) return;
    const err = subtitleFileError(file);
    if (err) {
      toast.error(t(err));
      return;
    }
    onUpload(decodeSubtitle(await file.arrayBuffer()), file.name);
  };
  const shift = (d: number) => onOffset(Math.max(-600, Math.min(600, Math.round((offset + d) * 10) / 10)));
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          size="icon"
          variant="ghost"
          aria-label={t("subs.title")}
          title={t("subs.title")}
          className={name && prefs.show ? "text-primary" : ""}
        >
          <Captions className="size-4" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="z-[60] w-72 space-y-3 p-3">
        <input
          ref={input}
          type="file"
          accept=".srt,.vtt"
          className="hidden"
          data-testid="subtitle-input"
          onChange={(e) => {
            void pick(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        <div className="flex items-center gap-2">
          <p className="min-w-0 flex-1 truncate text-sm font-medium" dir="auto">
            {name ?? t("subs.none")}
          </p>
          {name && (
            <Button size="icon" variant="ghost" className="size-8 shrink-0" aria-label={t("subs.remove")} onClick={onRemove}>
              <Trash2 className="size-4" />
            </Button>
          )}
        </div>
        <Button variant="secondary" size="sm" className="w-full" onClick={() => input.current?.click()}>
          <Upload className="size-4" /> {name ? t("subs.replace") : t("subs.add")}
        </Button>
        {name && (
          <>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-muted-foreground">{t("subs.timing")}</span>
              <div dir="ltr" className="flex items-center gap-1">
                <Button size="icon" variant="outline" className="size-7" aria-label={t("subs.earlier")} onClick={() => shift(-0.5)}>
                  <Minus className="size-3.5" />
                </Button>
                <span className="w-14 text-center text-xs tabular-nums">
                  {offset > 0 ? "+" : ""}
                  {offset.toFixed(1)}s
                </span>
                <Button size="icon" variant="outline" className="size-7" aria-label={t("subs.later")} onClick={() => shift(0.5)}>
                  <Plus className="size-3.5" />
                </Button>
              </div>
            </div>
            <div className="flex items-center justify-between gap-2 border-t border-border pt-3">
              <span className="text-xs text-muted-foreground">{t("subs.showMine")}</span>
              <Switch
                checked={prefs.show}
                aria-label={t("subs.showMine")}
                onCheckedChange={(show) => onPrefs({ ...prefs, show })}
              />
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-muted-foreground">{t("subs.size")}</span>
              <div className="flex gap-1">
                {([0, 1, 2] as const).map((s) => (
                  <Button
                    key={s}
                    size="sm"
                    variant={prefs.size === s ? "default" : "outline"}
                    className="h-7 w-9 px-0"
                    aria-label={`${t("subs.size")} ${s + 1}`}
                    onClick={() => onPrefs({ ...prefs, size: s })}
                  >
                    <span className={["text-[10px]", "text-xs", "text-sm"][s]}>A</span>
                  </Button>
                ))}
              </div>
            </div>
          </>
        )}
      </PopoverContent>
    </Popover>
  );
}

const SIZES = ["text-sm sm:text-base", "text-base sm:text-xl", "text-lg sm:text-2xl"];

/** Draws the current cue over the video; reads the player clock directly for smooth timing. */
export function SubtitleOverlay({
  cues,
  offset,
  size,
  playerRef,
  raised,
}: {
  cues: Cue[];
  offset: number;
  size: 0 | 1 | 2;
  playerRef: RefObject<PlayerHandle | null>;
  raised: boolean;
}) {
  const [text, setText] = useState("");
  useEffect(() => {
    const id = setInterval(() => setText(cueAt(cues, playerRef.current?.getTime() ?? 0, offset)), 150);
    return () => clearInterval(id);
  }, [cues, offset, playerRef]);
  if (!text) return null;
  return (
    <section
      className={`pointer-events-none absolute inset-x-0 z-10 flex justify-center px-4 transition-[bottom] duration-300 ${raised ? "bottom-28" : "bottom-3 sm:bottom-6"}`}
    >
      <p
        dir="auto"
        data-testid="subtitle-text"
        className={`max-w-[90%] whitespace-pre-line rounded-md bg-black/70 px-2.5 py-1 text-center font-medium leading-snug text-white ${SIZES[size]}`}
      >
        {text}
      </p>
    </section>
  );
}

export function CountdownOverlay({ value }: { value: number }) {
  const { t } = useI18n();
  if (value <= 0) return null;
  return (
    <section className="pointer-events-none absolute inset-0 z-20 flex flex-col items-center justify-center bg-black/40" role="status">
      <span key={value} className="countdown-pop text-7xl font-bold text-white drop-shadow-lg sm:text-8xl">
        {value}
      </span>
      <span className="mt-2 text-sm text-white/80">{t("countdown")}</span>
    </section>
  );
}
