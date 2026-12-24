import { describe, expect, it } from "vitest";
import { SCENES } from "@/features/tv/scenes";
import {
  verdictOf,
  type VerifyDay,
  type VMove,
  type VPart,
  type VReport,
} from "@/lib/chase/verify";
import {
  between,
  blipsOf,
  countOf,
  dayLine,
  deltaOf,
  fillOf,
  flaps,
  flapTime,
  GAUGES,
  offset,
  REACHES,
  reachOf,
  ringsOf,
  rivals,
  sayValue,
  slicesOf,
  sumOf,
} from "@/lib/targetfilm/board";
import { buildFilm, type TFilm } from "@/lib/targetfilm/story";

const ms = (hhmm: string) => Date.parse(`2026-05-14T${hhmm}:00Z`);
const near = {
  tor: 0,
  wind: 0,
  hail: 0,
  warned: 0,
  surveyed: null,
  closest: null,
  closestKind: null,
};
const spot = (name: string, lat: number, lon: number, cape = 2400) => ({
  place: `near ${name}`,
  lat,
  lon,
  peak: "2026-05-14T22:00:00Z",
  score: 66,
  cat: 4,
  torn: 10,
  cape,
  srh: 250,
  shear: 50,
  storms: 60,
  dew: 68,
  stp: 3,
  bust: 20,
  mode: "Discrete supercells",
  near: { ...near },
});
const rep = (k: VReport["k"], la: number, lo: number, at: string): VReport => ({
  t: ms(at),
  la,
  lo,
  k,
  m: null,
  p: "2 ENE Somewhere, KS",
});
const move: VMove = {
  from: 0,
  mi: 71,
  dir: "E",
  moved: true,
  why: "Its chance of storms fell.",
  after: {
    was: { ...near, hail: 1, closest: 3, closestKind: "h" },
    now: { ...near, tor: 1, wind: 1, closest: 2, closestKind: "t" },
    paid: "better",
  },
};
const reports = [
  rep("h", 38.02, -99.02, "18:10"),
  rep("h", 38.03, -98.97, "20:40"),
  rep("t", 38.02, -97.72, "21:30"),
  rep("w", 38.1, -97.6, "22:15"),
  rep("t", 33, -90, "23:00"),
];
const PARTS = [
  { id: "best", label: "Best place to be", weight: 30, score: 100, note: "" },
  { id: "hit", label: "On target", weight: 25, score: 90, note: "" },
  { id: "time", label: "Timing", weight: 15, score: 60, note: "" },
  { id: "order", label: "Right order", weight: 5, score: null, note: "" },
] as VPart[];
const day = (): VerifyDay => {
  const d = {
    day: "2026-05-14",
    spcTop: 4,
    backfill: false,
    final: true,
    quiet: false,
    targets: [spot("Newton, KS", 38, -97.7)],
    reports,
    warnings: [],
    tracks: [],
    missing: [],
    looks: [
      { t: ms("13:10"), spots: [spot("Dodge City, KS", 38, -99)], moves: [] },
      {
        t: ms("19:10"),
        spots: [spot("Newton, KS", 38, -97.7, 3100)],
        moves: [move],
      },
    ],
    paths: [],
    parts: PARTS,
  } as unknown as VerifyDay;
  return { ...d, verdict: verdictOf(d) };
};
const film = (): TFilm => buildFilm(day(), { secs: 36, kind: "data" })!;

describe("the instruments", () => {
  const cape = GAUGES.find((q) => q.id === "cape")!;
  it("fill to their scale and read out in people's units", () => {
    for (const q of GAUGES) {
      expect(fillOf(q, q.hi)).toBe(1);
      expect(fillOf(q, q.hi * 9)).toBe(1);
      expect(fillOf(q, q.lo)).toBe(0);
      expect(fillOf(q, -50)).toBe(0);
      expect(q.read(q.hi).length).toBeGreaterThan(2);
    }
    expect(sayValue(cape, 1670)).toBe("1,670");
    expect(
      sayValue(
        GAUGES.find((q) => q.id === "stp")!,
        4.62,
      ),
    ).toBe("4.6");
  });
  it("say what a retarget changed, and which way", () => {
    const f = film();
    const [a, b] = f.lanes[0].at;
    expect(deltaOf(cape, a, b)).toBe("+700");
    expect(deltaOf(cape, b, a)).toBe("−700");
    expect(deltaOf(cape, a, a)).toBe("same");
    // Halfway through the roll it stands halfway between the two spots.
    expect(between(cape, a, b, 0.5)).toBe((2400 + 3100) / 2);
    expect(between(cape, null, b, 1)).toBe(3100);
    expect(between(cape, null, b, 0)).toBe(cape.lo);
  });
});

describe("a scope around a target", () => {
  it("puts a storm where it was: miles east and miles north", () => {
    const s = { lat: 38, lon: -99 };
    const east = offset(s, 38, -98);
    expect(east.x).toBeGreaterThan(50);
    expect(east.x).toBeLessThan(58);
    expect(Math.abs(east.y)).toBeLessThan(1);
    const north = offset(s, 39, -99);
    expect(north.y).toBeCloseTo(69, 0);
    expect(north.mi).toBeCloseTo(69, 0);
  });
  it("reaches the closest storm, or as far as Jay asked", () => {
    const f = film();
    const s = f.lanes[0].at[1];
    const reach = reachOf([s], 0);
    expect(REACHES).toContain(reach);
    expect(reachOf([s], 250)).toBe(250);
    for (const r of REACHES) {
      const rings = ringsOf(r);
      expect(rings).toContain(50);
      expect(Math.max(...rings)).toBeLessThanOrEqual(r);
      expect([...rings].sort((a, b) => a - b)).toEqual(rings);
    }
  });
  it("shows only what came in while the target stood there", () => {
    const f = film();
    const first = f.lanes[0].at[0];
    const blips = blipsOf(f, first, ms("13:10"), ms("19:10"), 100);
    expect(blips.map((b) => b.k)).toEqual(["h"]);
    expect(blips[0].t).toBe(ms("18:10"));
  });
  it("counts by kind and keeps the closest", () => {
    const c = countOf(
      reports,
      { lat: 38, lon: -97.7 },
      ms("19:10"),
      ms("23:59"),
      50,
    );
    expect([c.t, c.w, c.h]).toEqual([1, 1, 0]);
    expect(sumOf(c)).toBe(2);
    expect(Math.round(c.near!)).toBeLessThan(4);
  });
});

describe("did moving help?", () => {
  it("ends on the same counts the log keeps", () => {
    const f = film();
    const turn = f.turns.find((x) => x.move.moved)!;
    const end = rivals(f, turn, Number.MAX_SAFE_INTEGER, 50);
    expect([end.was.t, end.was.w, end.was.h]).toEqual([0, 0, 1]);
    expect([end.now.t, end.now.w, end.now.h]).toEqual([1, 1, 0]);
    // Nothing yet at the moment it moved.
    const start = rivals(f, turn, ms("19:10"), 50);
    expect(sumOf(start.was) + sumOf(start.now)).toBe(0);
  });
});

describe("the day's timeline", () => {
  it("holds every report once, near ones inside the total", () => {
    const f = film();
    const line = dayLine(f);
    const sum = (n: Record<VReport["k"], number>) => n.t + n.w + n.h;
    const inside = f.reports.filter((r) => r.t >= line.from && r.t < line.to);
    expect(line.bins.reduce((a, b) => a + sum(b.n), 0)).toBe(inside.length);
    // The film's hours end half an hour after the last storm that mattered to the targets.
    expect(inside.length).toBe(4);
    expect(line.bins.reduce((a, b) => a + sum(b.near), 0)).toBe(
      f.reports.filter((r) => r.near.length).length,
    );
    for (const b of line.bins)
      expect(sum(b.near)).toBeLessThanOrEqual(sum(b.n));
    expect(line.from).toBeLessThanOrEqual(ms("13:10"));
    expect(line.to).toBeGreaterThanOrEqual(ms("22:45"));
    expect(line.looks.map((l) => l.turns)).toEqual([0, 1]);
    expect(line.peaks).toEqual([ms("22:00")]);
  });
});

describe("the grade taken apart", () => {
  it("adds up to the grade, leaving out what wasn't judged", () => {
    const slices = slicesOf(PARTS);
    expect(slices.map((s) => s.id)).toEqual(["best", "hit", "time"]);
    expect(slices[0].a).toBe(0);
    expect(slices[slices.length - 1].b).toBeCloseTo(1, 6);
    const sum = slices.reduce((a, s) => a + s.points, 0);
    expect(sum).toBeCloseTo((30 * 100 + 25 * 90 + 15 * 60) / 70, 5);
    expect(slicesOf([])).toEqual([]);
  });
});

describe("the departure board", () => {
  it("starts on the place it leaves and settles on the new one", () => {
    const a = "STOCKTON, GA";
    const b = "SUMATRA, FL";
    const say = (sec: number, speed = 1) =>
      flaps(a, b, sec, speed)
        .map((x) => (x.k < 1 ? "?" : x.now))
        .join("")
        .trimEnd();
    const whole = flapTime(Math.max(a.length, b.length));
    expect(say(0)).toBe(a);
    expect(say(whole / 2)).toContain("?");
    expect(say(whole + 0.01)).toBe(b);
    // Twice as fast, it is done in half the time.
    expect(say(whole / 2 + 0.01, 2)).toBe(b);
  });
});

describe("in Jay's Social Corner", () => {
  const at = SCENES.findIndex((s) => s.id === "vid-chase-data");
  const def = SCENES[at];
  it("stands beside the map version, with its own speed control", () => {
    expect(SCENES[at - 1].id).toBe("vid-chase-map");
    expect(def.group).toBe("Social videos");
    expect(def.social).toBe(true);
    // Never on the live TV pages, and it needs no map.
    expect(def.off).toBe(true);
    expect(def.map).toBe("none");
    const len = def.opts!.find((o) => o.key === "len")!;
    const speeds = (len.choices ?? []).map(([v]) => Number(v));
    expect(speeds.length).toBeGreaterThanOrEqual(8);
    for (const secs of speeds) {
      expect(
        (def.clip as (o: Record<string, string>) => number)({
          len: String(secs),
        }),
      ).toBe(secs);
      const f = buildFilm(day(), { secs, kind: "data" })!;
      expect(f.parts[f.parts.length - 1].b).toBeCloseTo(secs, 5);
      expect(f.parts.filter((p) => p.id === "look")).toHaveLength(2);
    }
  });
  it("starts from choices it offers", () => {
    for (const o of def.opts!) {
      if (!o.choices) continue;
      expect(o.choices.map(([v]) => v)).toContain(String(def.opt![o.key]));
      expect(o.def).toBe(def.opt![o.key]);
    }
    for (const k of def.live!)
      expect(def.opts!.some((o) => o.key === k)).toBe(true);
  });
});
