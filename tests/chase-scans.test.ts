import { describe, expect, it } from "vitest";
import {
  heading,
  isRetarget,
  isSwap,
  lookDue,
  nextScan,
  pairUp,
  retargetsOf,
  scansOf,
  whyMoved,
  type Scan,
  type ScanPick,
} from "@/lib/chase/scans";
import type { ChaseDay, Target } from "@/lib/chase/engine";

const pick = (
  place: string,
  lat: number,
  lon: number,
  o: Partial<ScanPick> = {},
): ScanPick => ({
  place,
  lat,
  lon,
  score: 60,
  cat: 3,
  torn: 5,
  cape: 1000,
  srh: 300,
  shear: 50,
  storms: 50,
  peak: "2026-12-22T21:00:00Z",
  dew: 68,
  stp: 3,
  bust: 18,
  mode: "Discrete supercells",
  ...o,
});
const BAY = pick("near Bay City, TX", 29, -96, { score: 61 });
const GARDENS = pick("near Central Gardens, TX", 30, -94, { score: 54 });
const LAKE = pick("near Lake Charles, LA", 30.25, -92.25, { score: 66 });
const FOREST = pick("near Forest Heights, TX", 30.25, -93.75, { score: 63 });

describe("the day's target log", () => {
  it("pairs each new pick with the old one nearest, even when the order swaps", () => {
    expect(pairUp([BAY, GARDENS], [BAY, FOREST])).toEqual([0, 1]);
    expect(pairUp([BAY, GARDENS], [FOREST, BAY])).toEqual([1, 0]);
    expect(pairUp([BAY], [FOREST, BAY])).toEqual([0, 0]);
  });

  it("keeps every look: away at midday and back by the evening is two retargets", () => {
    const a = nextScan(null, {
      at: "2026-12-22T07:47:05Z",
      picks: [BAY, GARDENS],
    });
    const b = nextScan(a, { at: "2026-12-22T17:06:17Z", picks: [BAY, LAKE] });
    const c = nextScan(b, { at: "2026-12-22T20:10:00Z", picks: [BAY, FOREST] });
    const day = [a, b, c];
    expect(a.moves).toEqual([]);
    expect(day.map(isRetarget)).toEqual([false, true, true]);
    expect(retargetsOf(day)).toHaveLength(2);
    expect(b.moves[0]).toMatchObject({ moved: false, mi: 0, why: "" });
    expect(b.moves[1].moved).toBe(true);
    expect(b.moves[1].mi).toBeGreaterThan(90);
    expect(b.moves[1].dir).toBe("E");
    expect(c.moves[1].dir).toBe("W");
    // First against last alone would have called it 23 miles: no retarget at all.
    expect(isRetarget(nextScan(a, { at: "x", picks: [BAY, FOREST] }))).toBe(
      false,
    );
  });

  it("tells a swap of the same two places from a move", () => {
    const a = nextScan(null, { at: "1", picks: [BAY, LAKE] });
    const b = nextScan(a, { at: "2", picks: [LAKE, BAY] });
    expect(isRetarget(b)).toBe(false);
    expect(isSwap(b)).toBe(true);
  });

  it("says why, from what the new look measured at both places", () => {
    expect(
      whyMoved(
        GARDENS,
        { ...GARDENS, score: 41, storms: 22, torn: 2 },
        { ...LAKE, storms: 64 },
      ),
    ).toBe(
      "Central Gardens, TX dropped from 5.4 to 4.1: SPC's tornado odds there went from 5% to 2% and its chance of storms fell from 50% to 22%. Lake Charles, LA scored 6.6, with a 5% tornado risk from SPC and a 64% chance of storms.",
    );
    expect(
      whyMoved(GARDENS, { ...GARDENS, score: 55 }, { ...LAKE, cape: 1800 }),
    ).toBe(
      "Central Gardens, TX still scored 5.5, but Lake Charles, LA came in higher at 6.6, with 1,800 J/kg of instability.",
    );
    // The first target moved beside the old second one: the second must stand clear of it.
    const near = pick("near Vinton, LA", 30.2, -93.6, { score: 80 });
    expect(whyMoved(GARDENS, { ...GARDENS, score: 70 }, BAY, near)).toContain(
      "too close to the first target",
    );
    expect(whyMoved(GARDENS, null, LAKE)).toContain("came out on top");
  });

  it("reads compass headings", () => {
    expect(heading({ lat: 35, lon: -97 }, { lat: 36, lon: -97 })).toBe("N");
    expect(heading({ lat: 35, lon: -97 }, { lat: 34, lon: -96 })).toBe("SE");
    expect(heading({ lat: 35, lon: -97 }, { lat: 35, lon: -98 })).toBe("W");
  });

  it("gives days from before the log the looks that were saved", () => {
    const t = (place: string, lat: number, lon: number) =>
      ({
        rank: 1,
        lat,
        lon,
        place,
        score: 60.4,
        spc: { cat: 3, torn: 5, hail: 15, wind: 15 },
        peak: "",
        sunset: null,
        hoursToSunset: 2,
        hour: {
          cape: 1000,
          srh: 200,
          shear: 40,
          ci: 40,
          pop: 90,
          dew: 66,
          stp: 1,
        },
        mode: { mode: "Discrete supercells" },
        bust: { pct: 20, reasons: [] },
        why: [],
      }) as unknown as Target;
    const day = {
      generated: "2026-12-20T23:42:42Z",
      targets: [t("near Harbor, OR", 42, -124)],
    };
    expect(scansOf(day)).toHaveLength(1);
    expect(scansOf(day)[0].picks[0]).toMatchObject({ score: 60, storms: 40 });
    const two = scansOf({
      ...day,
      earlier: {
        generated: "2026-12-20T17:06:18Z",
        targets: [t("near Madison, WI", 43, -89)],
      },
    } as ChaseDay);
    expect(two).toHaveLength(2);
    expect(isRetarget(two[1])).toBe(true);
    const log = [{ at: "x", picks: [], moves: [] }] as Scan[];
    expect(scansOf({ ...day, scans: log })).toBe(log);
  });
});

describe("when to look again", () => {
  const day = (generated: string, quiet = false) => ({
    generated,
    quiet,
    targets: [
      { sunset: "2026-12-22T23:31:00Z" },
      { sunset: "2026-12-22T23:19:00Z" },
    ],
  });
  const at = (iso: string) => Date.parse(iso);
  it("looks first thing, then again after each outlook", () => {
    expect(lookDue(null, 0, false).go).toBe(true);
    const d = day("2026-12-22T17:10:20Z");
    expect(lookDue(d, at("2026-12-22T20:10:00Z"), true).go).toBe(true);
    expect(lookDue(d, at("2026-12-22T17:30:00Z"), true).go).toBe(false);
  });
  it("never moves the targets once it is too late to drive there", () => {
    // What happened on December 22: a look at 6:35 PM CT, an hour after sunset.
    const d = day("2026-12-22T17:06:17Z");
    expect(lookDue(d, at("2026-12-23T00:35:22Z"), true).go).toBe(false);
    expect(lookDue(d, at("2026-12-22T22:10:00Z"), true).go).toBe(false);
  });
  it("looks at a quiet day twice, unless SPC brings a risk in", () => {
    const early = day("2026-12-21T06:03:44Z", true);
    expect(lookDue(early, at("2026-12-21T17:10:00Z"), false).go).toBe(true);
    const twice = day("2026-12-22T17:10:00Z", true);
    expect(lookDue(twice, at("2026-12-22T20:10:00Z"), false).go).toBe(false);
    expect(lookDue(twice, at("2026-12-22T20:10:00Z"), true).go).toBe(true);
  });
});
