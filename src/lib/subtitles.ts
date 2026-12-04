export type Cue = { start: number; end: number; text: string };

export const MAX_SUBTITLE_BYTES = 2 * 1024 * 1024;
export const SUBTITLE_EXTENSIONS = ["srt", "vtt"];
/** Playback starting this close to the beginning gets a shared 3-2-1 countdown. */
export const COUNTDOWN_SECONDS = 3;
export const COUNTDOWN_WINDOW = 5;
export function shouldCountdown(position: number) {
  return position < COUNTDOWN_WINDOW;
}

function stamp(value: string): number | null {
  const m = value.trim().match(/^(?:(\d+):)?(\d{1,2}):(\d{1,2})(?:[.,](\d{1,3}))?$/);
  if (!m) return null;
  const ms = (m[4] ?? "0").padEnd(3, "0");
  return Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(ms) / 1000;
}

/** Parses SRT or WebVTT into sorted cues; formatting tags are stripped. */
export function parseSubtitles(input: string): Cue[] {
  const cues: Cue[] = [];
  const blocks = input.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").split(/\n{2,}/);
  for (const block of blocks) {
    const lines = block.split("\n");
    const i = lines.findIndex((l) => l.includes("-->"));
    if (i < 0) continue;
    const [a, b] = (lines[i] ?? "").split("-->");
    const start = stamp(a ?? "");
    const end = stamp((b ?? "").trim().split(/\s+/)[0] ?? "");
    const text = lines
      .slice(i + 1)
      .join("\n")
      .replace(/<[^>]+>/g, "")
      .replace(/\{\\[^}]*\}/g, "")
      .trim();
    if (start === null || end === null || end <= start || !text) continue;
    cues.push({ start, end, text });
  }
  return cues.sort((x, y) => x.start - y.start);
}

/** Text shown at a video time; positive offset shows subtitles later. */
export function cueAt(cues: Cue[], time: number, offset: number): string {
  const t = time - offset;
  return cues
    .filter((c) => c.start <= t && t < c.end)
    .map((c) => c.text)
    .join("\n");
}

/** Many Persian subtitles are saved as Windows-1256, not UTF-8. */
export function decodeSubtitle(bytes: ArrayBuffer): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1256").decode(bytes);
  }
}

export function subtitleFileError(file: { name: string; size: number }) {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (!SUBTITLE_EXTENSIONS.includes(ext)) return "subs.badType" as const;
  if (file.size === 0 || file.size > MAX_SUBTITLE_BYTES) return "subs.badSize" as const;
  return null;
}
