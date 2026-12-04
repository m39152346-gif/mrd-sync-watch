import { describe, expect, it } from "vitest";
import { cueAt, decodeSubtitle, parseSubtitles, shouldCountdown, subtitleFileError } from "./subtitles";

const srt = `1\r\n00:00:01,000 --> 00:00:03,500\r\n<i>سلام</i>\r\n\r\n2\r\n00:01:00,000 --> 00:01:02,000\r\nSecond\r\nline\r\n`;

describe("subtitles", () => {
  it("parses SRT and VTT cues", () => {
    expect(parseSubtitles(srt)).toEqual([
      { start: 1, end: 3.5, text: "سلام" },
      { start: 60, end: 62, text: "Second\nline" },
    ]);
    const vtt = "WEBVTT\n\n00:02.000 --> 00:04.000 align:start\nHi";
    expect(parseSubtitles(vtt)).toEqual([{ start: 2, end: 4, text: "Hi" }]);
  });
  it("applies the shared offset", () => {
    const cues = parseSubtitles(srt);
    expect(cueAt(cues, 2, 0)).toBe("سلام");
    expect(cueAt(cues, 2, 2)).toBe("");
    expect(cueAt(cues, 4, 2)).toBe("سلام");
  });
  it("reads Windows-1256 Persian files", () => {
    expect(decodeSubtitle(new Uint8Array([0xd3, 0xe1, 0xc7, 0xe3]).buffer)).toBe("سلام");
  });
  it("accepts only srt/vtt up to 2 MB", () => {
    expect(subtitleFileError({ name: "a.srt", size: 10 })).toBeNull();
    expect(subtitleFileError({ name: "a.txt", size: 10 })).toBe("subs.badType");
    expect(subtitleFileError({ name: "a.vtt", size: 3 * 1024 * 1024 })).toBe("subs.badSize");
  });
  it("counts down only near the start", () => {
    expect(shouldCountdown(0)).toBe(true);
    expect(shouldCountdown(30)).toBe(false);
  });
});
