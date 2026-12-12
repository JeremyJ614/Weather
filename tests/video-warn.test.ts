import { describe, expect, it } from "vitest";
import {
  advice,
  localClock,
  localDay,
  pathBox,
  pickWarning,
  type Warn,
} from "@/features/tv/scenes/video/warn";

const w = (o: Partial<Warn>): Warn => ({
  id: "a",
  event: "Flood Warning",
  headline: "",
  area: "Lake, FL",
  states: ["FL"],
  severity: "Severe",
  sent: "2026-12-12T08:00:00-05:00",
  expires: "2026-12-12T20:00:00-05:00",
  sender: "Melbourne FL",
  color: "#0f0",
  rank: 8,
  tags: [],
  pds: false,
  d: "",
  ...o,
});
const NOW = Date.parse("2026-12-12T15:00:00-05:00");

describe("pickWarning", () => {
  it("takes the most dangerous live warning, a drawn shape first", () => {
    const list = [
      w({ id: "zone", rank: 7 }),
      w({ id: "tor", event: "Tornado Warning", rank: 1, d: "M1 1L2 2" }),
      w({ id: "flash", event: "Flash Flood Warning", rank: 3, d: "M1 1L2 2" }),
    ];
    expect(pickWarning(list, "auto", () => true, NOW)?.id).toBe("tor");
    expect(pickWarning(list, "ff", () => true, NOW)?.id).toBe("flash");
    expect(pickWarning(list, "svr", () => true, NOW)).toBeNull();
    expect(pickWarning(list, "storm", () => true, NOW)?.id).toBe("tor");
  });
  it("skips expired warnings and ones the map cannot show", () => {
    const list = [
      w({ id: "old", rank: 1, expires: "2026-12-12T10:00:00-05:00" }),
      w({ id: "ak", rank: 2, states: ["AK"] }),
      w({ id: "ok", rank: 9 }),
    ];
    const placed = (x: Warn) => !x.states.includes("AK");
    expect(pickWarning(list, "auto", placed, NOW)?.id).toBe("ok");
  });
  it("puts a PDS ahead of the same kind without one", () => {
    const list = [
      w({ id: "plain", event: "Tornado Warning", rank: 1, d: "M1 1L2 2" }),
      w({
        id: "pds",
        event: "Tornado Warning",
        rank: 1,
        d: "M1 1L2 2",
        pds: true,
      }),
    ];
    expect(pickWarning(list, "tor", () => true, NOW)?.id).toBe("pds");
  });
});

describe("helpers", () => {
  it("finds a path's box", () => {
    expect(pathBox("M10.5 20L30 5L25 40Z")).toEqual([10.5, 5, 30, 40]);
    expect(pathBox("")).toBeNull();
  });
  it("reads the office's own clock and zone", () => {
    const head =
      "Flood Warning issued December 12 at 6:11AM EST until December 12 at 12:00PM EST";
    expect(localClock("2026-12-12T12:00:00-05:00", head)).toBe("12:00 PM EST");
    expect(localClock("2026-12-12T21:45:00-06:00", "")).toBe("9:45 PM");
    expect(localDay("2026-12-12T12:00:00-05:00")).toBe("SAT");
  });
  it("gives plain advice for every kind of warning", () => {
    expect(advice("Tornado Warning").big).toBe("TAKE COVER NOW");
    expect(advice("Flash Flood Warning").big).toMatch(/DROWN/);
    expect(advice("Special Weather Statement").big).toBe("STAY ALERT");
  });
});
