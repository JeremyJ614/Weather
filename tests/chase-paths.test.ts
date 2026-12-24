import { describe, expect, it } from "vitest";
import type { ChaseDay } from "@/lib/chase/engine";
import { gradeDay, paidOff, payoffs } from "@/lib/chase/grading";
import { looksOf } from "@/lib/chase/looks";
import { pathsOf, stoodAt, type Scan } from "@/lib/chase/scans";
import {
  becameOf,
  legAt,
  nearTarget,
  placesOf,
  verdictOf,
  type VReport,
} from "@/lib/chase/verify";
import type { Report } from "@/lib/warnings/reports";

/* A day with two retargets: at 11:06 AM the second target leaves Enid for Tulsa and becomes the
   first, at 3:10 PM the other one shifts four miles and then nothing moves again. */
const ms = (hhmm: string) => Date.parse(`2026-05-14T${hhmm}:00Z`);
const pick = (place: string, lat: number, lon: number, score = 60) => ({
  place: `near ${place}`,
  lat,
  lon,
  score,
  cat: 4,
  torn: 10,
  cape: 2400,
  srh: 250,
  shear: 50,
  storms: 60,
  peak: "2026-05-14T22:00:00Z",
  dew: 68,
  stp: 3,
  bust: 20,
  mode: "Discrete supercells",
});
const move = (from: number, mi: number, moved: boolean) => ({
  from,
  mi,
  dir: "E",
  moved,
  left: null,
  why: moved ? "The storms are going up further east." : "",
});
const LOG = [
  {
    at: "2026-05-14T13:00:00Z",
    picks: [
      pick("Hays, KS", 38.9, -99.3, 70),
      pick("Enid, OK", 36.4, -97.9, 62),
    ],
    moves: [],
  },
  {
    at: "2026-05-14T16:06:00Z",
    picks: [
      pick("Tulsa, OK", 36.1, -95.9, 74),
      pick("Hays, KS", 38.9, -99.3, 66),
    ],
    moves: [move(1, 113, true), move(0, 0, false)],
  },
  {
    at: "2026-05-14T20:10:00Z",
    picks: [
      pick("Tulsa, OK", 36.1, -95.9, 75),
      pick("Hays, KS", 38.9, -99.23, 61),
    ],
    moves: [move(0, 0, false), move(1, 4, false)],
  },
] as unknown as Scan[];
const raw = (
  kind: Report["kind"],
  lat: number,
  lon: number,
  at: string,
  mag: number | null = null,
): Report => ({
  kind,
  type:
    kind === "tornado" ? "TORNADO" : kind === "hail" ? "HAIL" : "TSTM WND GST",
  mag,
  unit: kind === "hail" ? "INCH" : "MPH",
  city: "Somewhere",
  county: "Some",
  st: "OK",
  lat,
  lon,
  valid: new Date(ms(at)).toISOString(),
  remark: "",
  source: "",
});
const slim = (r: Report): VReport => ({
  t: Date.parse(r.valid),
  la: r.lat,
  lo: r.lon,
  k: r.kind === "tornado" ? "t" : r.kind === "hail" ? "h" : "w",
  m: r.mag,
  p: `${r.city}, ${r.st}`,
});
const DAY = {
  day: "2026-05-14",
  generated: LOG[2].at,
  quiet: false,
  spcTop: 4,
  candidates: 30,
  targets: LOG[2].picks.map((p, i) => ({
    rank: i + 1,
    place: p.place,
    lat: p.lat,
    lon: p.lon,
    score: p.score,
    spc: { cat: 4, torn: 10, hail: 30, wind: 30 },
    peak: p.peak,
    sunset: null,
    hoursToSunset: 3,
    hour: {},
    mode: { mode: p.mode, flavor: "Classic", hailIn: 2, notes: [] },
    bust: { pct: 20, reasons: [] },
    why: [],
  })),
  scans: LOG,
} as unknown as ChaseDay;

describe("each target followed back through the day", () => {
  const [one, two] = pathsOf(LOG);
  it("knows where a target came from, whatever its rank was then", () => {
    expect(one.map((l) => l.place)).toEqual([
      "near Enid, OK",
      "near Tulsa, OK",
      "near Tulsa, OK",
    ]);
    expect(two.map((l) => l.place)).toEqual(Array(3).fill("near Hays, KS"));
    expect(one.map((l) => l.pick)).toEqual([1, 0, 0]);
  });
  it("hands over at the minute of the look, with no gap and no overlap", () => {
    expect(stoodAt(one, ms("16:05"))?.place).toBe("near Enid, OK");
    expect(stoodAt(one, ms("16:06"))?.place).toBe("near Tulsa, OK");
    expect(one[0].from).toBe(-Infinity);
    expect(one[2].to).toBe(Infinity);
    for (let i = 1; i < one.length; i++)
      expect(one[i].from).toBe(one[i - 1].to);
    // Something nobody timed counts against the last place.
    expect(stoodAt(one, NaN)?.place).toBe("near Tulsa, OK");
  });
});

describe("a storm counts for a target only while it was the target", () => {
  const reps = [
    // On Enid before the move, and again hours after it left.
    raw("hail", 36.7, -97.9, "15:00", 1.75),
    raw("tornado", 36.4, -97.8, "21:00"),
    // On Tulsa before it was picked, and after.
    raw("wind", 36.1, -95.8, "14:00", 70),
    raw("tornado", 36.2, -95.9, "22:30"),
  ];
  const d = { reports: reps.map(slim), warnings: [], tracks: [] };
  const { looks, paths } = looksOf(DAY, d, reps);
  it("in the miles and the counts of each spot", () => {
    const enid = looks[0].spots[1].near;
    expect([enid.tor, enid.wind, enid.hail]).toEqual([0, 0, 1]);
    const tulsa = looks[2].spots[0].near;
    expect([tulsa.tor, tulsa.wind, tulsa.hail]).toEqual([1, 0, 0]);
    const all = nearTarget((t) => legAt(paths[0], t), d);
    expect([all.tor, all.wind, all.hail]).toEqual([1, 0, 1]);
    expect(all.closestKind).toBe("t");
  });
  it("in the headline", () => {
    const v = verdictOf({
      quiet: false,
      targets: DAY.targets as never,
      ...d,
      paths,
    });
    expect(v.near[0].tor).toBe(1);
    expect(v.near[1].tor).toBe(0);
    expect(v.headline).toBe("Target 1 inside 50 miles of a tornado report");
    // A tornado at the old spot after the target had left is nobody's hit.
    const late = { ...d, reports: [slim(reps[1])] };
    expect(
      verdictOf({
        quiet: false,
        targets: DAY.targets as never,
        ...late,
        paths,
      }).headline,
    ).toMatch(/^Storms fired elsewhere/);
  });
  it("and in the grade", () => {
    const before = gradeDay(DAY, [raw("tornado", 36.1, -95.8, "14:00")], true);
    const after = gradeDay(DAY, [raw("tornado", 36.1, -95.8, "22:00")], true);
    expect(after.grade).toBeGreaterThan(before.grade);
  });
  it("tells which final target each of the morning's picks became", () => {
    // Enid was second in the morning and became Target 1.
    expect(becameOf(LOG[0].picks, paths)).toEqual([1, 0]);
    expect(becameOf([{ lat: 30, lon: -90 }], paths)).toEqual([-1]);
  });
  it("names a place once however often it was looked at", () => {
    expect(placesOf(paths[0]).map((l) => l.place)).toEqual([
      "near Enid, OK",
      "near Tulsa, OK",
    ]);
    // Four miles is the same place measured again.
    expect(placesOf(paths[1])).toHaveLength(1);
    expect(placesOf(undefined)).toEqual([]);
  });
});

describe("was the move worth making", () => {
  const pays = (...r: Report[]) => payoffs(LOG, r);
  it("sets both spots against each other from the move on", () => {
    // Only the one retarget is judged: a shift of four miles isn't one.
    expect(pays()).toHaveLength(1);
    const [good] = pays(raw("tornado", 36.1, -95.8, "22:00"));
    expect(paidOff(good.picks[0].was, good.picks[0].now)).toBe("better");
    const [bad] = pays(raw("tornado", 36.4, -97.8, "22:00"));
    expect(paidOff(bad.picks[0].was, bad.picks[0].now)).toBe("worse");
    // What fell on the old spot before it was left is no reason to have stayed.
    const [past] = pays(raw("tornado", 36.4, -97.8, "15:00"));
    expect(paidOff(past.picks[0].was, past.picks[0].now)).toBe("same");
  });
  it("puts it on the look for the videos", () => {
    const reps = [raw("tornado", 36.2, -95.9, "22:30")];
    const { looks } = looksOf(
      DAY,
      { reports: reps.map(slim), warnings: [], tracks: [] },
      reps,
    );
    expect(looks[1].moves[0].after).toMatchObject({
      paid: "better",
      was: { tor: 0 },
      now: { tor: 1 },
    });
    // The one that stayed has nothing to compare.
    expect(looks[1].moves[1].after).toBeUndefined();
  });
});
