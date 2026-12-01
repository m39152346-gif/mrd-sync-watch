import { describe, expect, it } from "vitest";
import { onlineViewers } from "./room-presence";

describe("server room presence", () => {
  it("lists online viewers even when their timestamp disagrees with the phone clock", () => {
    expect(
      onlineViewers([
        {
          id: "host",
          display_name: "Host",
          color: "",
          is_host: true,
          last_seen_at: "2000-01-01",
          online: true,
        },
        {
          id: "guest",
          display_name: "Guest",
          color: "",
          is_host: false,
          last_seen_at: "2000-01-01",
          online: true,
        },
        {
          id: "away",
          display_name: "Away",
          color: "",
          is_host: false,
          last_seen_at: "2099-01-01",
          online: false,
        },
      ]).map((viewer) => viewer.id),
    ).toEqual(["host", "guest"]);
  });
});
