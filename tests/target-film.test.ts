import { describe, expect, it } from "vitest";
import { STYLE_IDS } from "@/features/map/styles";
import { SCENES } from "@/features/tv/scenes";
import {
  verdictOf,
  type VerifyDay,
  type VLook,
  type VMove,
  type VReport,
} from "@/lib/chase/verify";
import {
  buildPath,
  camAt,
  place,
  VIEWS,
  type Rooms,
} from "@/lib/targetfilm/camera";
import { mercX, mercY } from "@/lib/chasefilm/camera";
import { cells, flowOf } from "@/lib/targetfilm/flow";
import {
  between,
  closeUp,
  cover,
  regionOf,
  scanTimes,
} from "@/lib/targetfilm/sky";
import {
  buildFilm,
  filmAt,
  heldText,
  hitWord,
  HZ,
  lookAt,
  sayPlace,
  spotAt,
  tally,
  timeAt,
  type TFilm,
} from "@/lib/targetfilm/story";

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
const spot = (name: string, lat: number, lon: number, score = 66) => ({
  place: `near ${name}`,
  lat,
  lon,
  peak: "2026-05-14T22:00:00Z",
  score,
  cat: 4,
  torn: 10,
  cape: 2400,
  srh: 250,
  shear: 50,
  storms: 60,
  dew: 68,
  stp: 3,
  bust: 20,
  mode: "Discrete supercells",
  near: { ...near },
});
const move = (from: number, mi: number, moved: boolean): VMove => ({
  from,
  mi,
  dir: "E",
  moved,
  why: moved ? "Its chance of storms fell." : "",
});
const rep = (k: VReport["k"], la: number, lo: number, at: string): VReport => ({
  t: ms(at),
  la,
  lo,
  k,
  m: null,
  p: "2 ENE Somewhere, OK",
});
const LOOKS: VLook[] = [
  {
    t: ms("13:00"),
    spots: [spot("Hays, KS", 38.9, -99.3), spot("Enid, OK", 36.4, -97.9)],
    moves: [],
  },
  {
    t: ms("16:06"),
    spots: [spot("Tulsa, OK", 36.1, -95.9), spot("Hays, KS", 38.9, -99.3)],
    moves: [move(1, 113, true), move(0, 0, false)],
  },
  {
    t: ms("20:10"),
    spots: [spot("Tulsa, OK", 36.1, -95.9), spot("Salina, KS", 38.8, -97.6)],
    moves: [move(0, 0, false), move(1, 92, true)],
  },
];
const REPORTS = [
  rep("h", 36.5, -97.9, "15:00"),
  rep("w", 36.3, -96.4, "19:20"),
  rep("t", 36.2, -95.6, "21:40"),
  rep("h", 38.7, -97.4, "22:15"),
];
const day = (looks = LOOKS, reports = REPORTS): VerifyDay => {
  const targets = (looks[looks.length - 1]?.spots ?? []).map((s) => ({
    place: s.place,
    lat: s.lat,
    lon: s.lon,
    score: s.score,
    peak: s.peak,
    mode: s.mode,
  }));
  const d = {
    day: "2026-05-14",
    quiet: false,
    spcTop: 4,
    backfill: false,
    final: true,
    targets,
    reports,
    warnings: [
      {
        k: "TO",
        t: ms("21:30"),
        e: ms("22:10"),
        ring: [
          [-95.9, 36],
          [-95.4, 36],
          [-95.4, 36.4],
          [-95.9, 36],
        ],
      },
    ],
    tracks: [],
    missing: [],
    looks,
    paths: [],
    parts: [],
  } as unknown as VerifyDay;
  return { ...d, verdict: verdictOf(d) };
};
const make = (secs = 36, kind: "map" | "data" = "map", d = day()): TFilm =>
  buildFilm(d, { secs, kind })!;
const def = SCENES.find((s) => s.id === "vid-chase-map")!;
const speeds = def.opts!.find((o) => o.key === "len")!.choices!;

describe("a day of the outlook as a film", () => {
  it("fills every speed on offer, part after part, with no gap", () => {
    expect(speeds.length).toBeGreaterThanOrEqual(8);
    for (const kind of ["map", "data"] as const)
      for (const [secs] of speeds) {
        const f = make(+secs, kind);
        expect(f.secs).toBe(+secs);
        expect(f.parts[0].a).toBe(0);
        expect(f.parts[f.parts.length - 1].b).toBeCloseTo(+secs, 6);
        f.parts.forEach((p, i) => {
          expect(p.b, `${kind} ${secs} ${p.id}`).toBeGreaterThan(p.a);
          if (i) expect(p.a).toBeCloseTo(f.parts[i - 1].b, 6);
        });
        expect((def.clip as (o: object) => number)({ len: secs })).toBe(+secs);
      }
  });
  it("shows every look and every retarget, in the order they came", () => {
    const f = make();
    const looks = f.parts.flatMap((p) => (p.id === "look" ? [p] : []));
    expect(looks.map((p) => p.look)).toEqual([0, 1, 2]);
    expect(looks.map((p) => timeAt(f, p.a + 0.05))).toEqual(
      LOOKS.map((l) => l.t),
    );
    expect(f.moved).toBe(2);
    expect(f.turns.map((t) => [t.from.name, t.to.name])).toEqual([
      ["Enid, OK", "Tulsa, OK"],
      ["Hays, KS", "Salina, KS"],
    ]);
    expect(looks[1].steps.map((s) => [s.lane, s.kind])).toContainEqual([
      0,
      "move",
    ]);
    // A step belongs to the look it is in.
    for (const p of looks)
      for (const s of p.steps) {
        expect(s.a).toBeGreaterThanOrEqual(p.a);
        expect(s.b).toBeLessThanOrEqual(p.b + 1e-6);
      }
  });
  it("follows a target through a change of rank", () => {
    const f = make();
    expect(f.lanes[0].at.map((s) => s.name)).toEqual([
      "Enid, OK",
      "Tulsa, OK",
      "Tulsa, OK",
    ]);
    expect(f.lanes[0].at.map((s) => s.k)).toEqual([1, 0, 0]);
    expect(spotAt(f.lanes[1], ms("19:00"))?.name).toBe("Hays, KS");
    expect(spotAt(f.lanes[1], ms("20:10"))?.name).toBe("Salina, KS");
  });
  it("never runs its clock backward while the storms play", () => {
    for (const secs of [12, 36, 110]) {
      const f = make(secs);
      for (const p of f.parts) {
        if (p.id !== "run") continue;
        const a = Math.ceil(p.a * HZ);
        const b = Math.floor(p.b * HZ);
        for (let i = a + 1; i <= b; i++)
          expect(f.time[i]).toBeGreaterThanOrEqual(f.time[i - 1]);
      }
    }
  });
  it("brings each report up at the minute it came in", () => {
    const f = make();
    const end = f.parts.filter((p) => p.id === "run").pop()!;
    f.reports.forEach((r, i) => {
      if (i) expect(r.at).toBeGreaterThanOrEqual(f.reports[i - 1].at);
      expect(r.at).toBeLessThanOrEqual(end.b + 1e-6);
      expect(Math.abs(timeAt(f, r.at) - r.t)).toBeLessThan(20 * 60_000);
    });
    const at = filmAt(f, ms("21:40"));
    expect(Math.abs(timeAt(f, at) - ms("21:40"))).toBeLessThan(6 * 60_000);
    expect(lookAt(f, at)).toBe(2);
  });
  it("measures a target against what came while it stood there", () => {
    const f = make();
    // The hail that hit Enid at 10 AM was Target 1's; the tornado by Tulsa came after the move.
    expect(f.lanes[0].at[0].hit?.r.k).toBe("h");
    expect(f.lanes[0].best.to?.r.k).toBe("t");
    expect(f.lanes[0].best.name).toBe("Tulsa, OK");
    expect(tally(f, 0, f.secs).t).toBe(1);
    expect(tally(f, 0, 0)).toMatchObject({ t: 0, w: 0, h: 0 });
    // Hays saw nothing; the second target's storm came at its last place.
    expect(f.lanes[1].best.name).toBe("Salina, KS");
  });
  it("stands on its own for one look, no storms and a day without targets", () => {
    const one = make(36, "map", day([LOOKS[0]]));
    expect(one.moved).toBe(0);
    expect(one.turns).toEqual([]);
    expect(one.parts.some((p) => p.id === "paid")).toBe(false);
    const dry = make(36, "map", day(LOOKS, []));
    expect(dry.lanes.every((l) => l.best.to === null)).toBe(true);
    expect(dry.parts[dry.parts.length - 1].b).toBeCloseTo(36, 6);
    expect(hitWord(dry.lanes[0])).toBe("MISS");
    const none = day([{ t: ms("13:00"), spots: [], moves: [] }]);
    expect(buildFilm(none, { secs: 36 })).toBeNull();
    expect(buildFilm({ ...none, looks: [] }, { secs: 36 })).toBeNull();
  });
  it("reads places and counts out in plain words", () => {
    expect(sayPlace("1 S Orange Beach, AL")).toBe("1 mi S of Orange Beach, AL");
    expect(sayPlace("Orange Beach, AL")).toBe("Orange Beach, AL");
    expect(heldText({ tor: 1, wind: 2, hail: 0 })).toMatch(/1 tornado/);
  });
});

describe("the camera", () => {
  const W = 1080;
  const H = 1350;
  const pic = { w: W, h: H, top: 330, bottom: 330, left: 60, right: 60 };
  const rooms: Rooms = {
    pic,
    over: { ...pic, top: 420 },
    first: { ...pic, top: 60, bottom: 640 },
    paid: { ...pic, bottom: 560 },
    last: { ...pic, bottom: 560 },
  };
  it("keeps the targets of the moment in the picture while the clock runs", () => {
    const f = make();
    for (const view of VIEWS) {
      const path = buildPath(f, rooms, view);
      for (const p of f.parts) {
        if (p.id !== "run") continue;
        for (let s = p.a + 0.2; s < p.b; s += 0.4) {
          const c = camAt(path, s * HZ);
          const t = timeAt(f, s);
          for (const l of f.lanes) {
            const at = spotAt(l, t);
            if (!at) continue;
            const q = place(c, pic, mercX(at.lon), mercY(at.lat))!;
            expect(q, `${view} ${s.toFixed(1)}`).not.toBeNull();
            expect(q.x, `${view} ${s.toFixed(1)} ${at.name}`).toBeGreaterThan(
              -W * 0.1,
            );
            expect(q.x, `${view} ${s.toFixed(1)} ${at.name}`).toBeLessThan(
              W * 1.1,
            );
            expect(q.y).toBeGreaterThan(-H * 0.05);
            expect(q.y).toBeLessThan(H);
          }
        }
      }
    }
  });
  it("moves smoothly: no jump from one picture to the next", () => {
    for (const view of VIEWS) {
      const p = buildPath(make(), rooms, view);
      for (let i = 1; i < p.n; i++) {
        expect(Number.isFinite(p.zoom[i])).toBe(true);
        expect(
          Math.abs(p.zoom[i] - p.zoom[i - 1]),
          `${view} ${i}`,
        ).toBeLessThan(0.25);
        expect(Math.abs(p.bearing[i] - p.bearing[i - 1])).toBeLessThan(4);
      }
    }
  });
  it("stays level when asked to look straight down", () => {
    const p = buildPath(make(), rooms, "top");
    expect(Math.max(...p.pitch)).toBe(0);
    expect(Math.max(...p.bearing.map(Math.abs))).toBe(0);
  });
});

describe("the archived radar", () => {
  it("asks for few pictures, around the targets, in order", () => {
    const f = make(110);
    for (const [tier, most] of [
      ["low", 32],
      ["mid", 52],
      ["high", 72],
    ] as const) {
      const t = scanTimes(f, tier);
      expect(t.length).toBeGreaterThan(5);
      expect(t.length).toBeLessThanOrEqual(most);
      expect([...t].sort((a, b) => a - b)).toEqual(t);
      expect(t.every((x) => x % 300_000 === 0)).toBe(true);
      const r = regionOf(f, tier);
      expect(r.nx * r.ny).toBeLessThanOrEqual(tier === "low" ? 6 : 12);
    }
    const c = closeUp(f, 0)!;
    expect(c.t).toBe(ms("21:40"));
    expect(c.region.nx * c.region.ny).toBeLessThanOrEqual(16);
  });
  it("covers a box with whole tiles and finds the pictures around a moment", () => {
    expect(cover(0.26, 0.26, 0.49, 0.49, 2)).toEqual({
      z: 2,
      x: 1,
      y: 1,
      nx: 1,
      ny: 1,
    });
    expect(between([0, 10, 20], 15)).toEqual({ i: 1, j: 2, k: 0.5 });
    expect(between([0, 10, 20], 99)).toEqual({ i: 2, j: 2, k: 0 });
    expect(between([], 1)).toBeNull();
  });
  it("sees which way a storm went between two of them", () => {
    const W = 512;
    const H = 256;
    const blob = (cx: number, cy: number) => {
      const a = new Uint8Array(W * H);
      for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++) {
          const r = Math.hypot(x - cx, y - cy);
          if (r < 40) a[y * W + x] = 170 - r + ((x * 7 + y * 13) % 9);
        }
      return cells(a, W, H);
    };
    // 24 pixels right and 12 up, as shares of the picture.
    const f = flowOf(blob(200, 140), blob(224, 128), 60);
    const i =
      (Math.round((140 / H) * (f.h - 1)) * f.w +
        Math.round((200 / W) * (f.w - 1))) *
      2;
    expect(f.d[i] * W).toBeGreaterThan(16);
    expect(f.d[i] * W).toBeLessThan(32);
    expect(f.d[i + 1] * H).toBeLessThan(-6);
    expect(f.d[i + 1] * H).toBeGreaterThan(-18);
    // Nothing in the sky: nothing moves.
    const dry = cells(new Uint8Array(W * H), W, H);
    expect(Math.max(...flowOf(dry, dry, 60).d.map(Math.abs))).toBe(0);
  });
});

describe("in Jay's Social Corner", () => {
  it("is a page of its own beside the first How Close Was It", () => {
    const at = SCENES.findIndex((s) => s.id === "vid-chase-map");
    expect(SCENES[at - 1].id).toBe("vid-chase-verify");
    expect(def).toMatchObject({
      social: true,
      off: true,
      flat: true,
      own: true,
    });
    // Changed while it plays, so the desk under the picture never reloads it.
    for (const k of ["len", "view", "radar", "aim"])
      expect(def.live).toContain(k);
    for (const o of def.opts!) {
      expect(def.opt, o.key).toHaveProperty(o.key);
      if (o.type === "select")
        expect(o.choices!.map((c) => c[0])).toContain(def.opt![o.key]);
    }
    expect(STYLE_IDS.length).toBeGreaterThan(5);
  });
});
