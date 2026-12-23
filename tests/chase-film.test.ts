import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  hourPrefix,
  keysOf,
  polar,
  readLevel3,
  refOf,
  spinAt,
  tallest,
  topNear,
  valueAt,
  wetShare,
  type L3Scan,
} from "@/lib/chasefilm/level3";
import {
  HZ,
  beatAt,
  buildFilm,
  filmAt,
  foeAt,
  placeName,
  read,
  type FilmChase,
} from "@/lib/chasefilm/story";
import {
  CUE,
  CUE_KEYS,
  MOST_CUES,
  cueAt,
  cueOpts,
  cuesOf,
  parseCues,
} from "@/lib/chasefilm/cues";
import {
  between,
  lifePicks,
  motionAt,
  pickScans,
  spread,
  turns,
} from "@/lib/chasefilm/picks";
import {
  buildPath,
  camAt,
  farDay,
  overview,
  mercY,
} from "@/lib/chasefilm/camera";
import {
  AIM_MOST,
  NO_AIM,
  aimText,
  aimed,
  parseAim,
} from "@/lib/chasefilm/aim";
import { brightVelocity, lightness } from "@/lib/chasefilm/glow";
import { lightAt } from "@/lib/chasefilm/light";
import { heroCam, skyPath } from "@/lib/chasefilm/skycam";
import { SCENES } from "@/features/tv/scenes";
import { Flight } from "@/features/chasefilm/flight";
import { Reel, type ReelState } from "@/features/chasefilm/reel";
import { STYLE_IDS, buildStyle } from "@/features/map/styles";
import { rampAt, velocityStops } from "@/features/replay/radar/level2/palettes";

/* The archive's own packing is not what is tested here. */
vi.mock("bz2", () => ({ decompress: (b: Uint8Array) => b }));

/** A small reflectivity file as NOAA lays one out: heading, message header, 360 rows of 8 gates. */
function file(code: number, value: (row: number, gate: number) => number) {
  const rows = 360;
  const gates = 8;
  const head = 30;
  const f = new Uint8Array(head + 120 + 30 + rows * (6 + gates));
  const v = new DataView(f.buffer);
  const at = head;
  v.setInt16(at, code);
  v.setInt16(at + 18, -1);
  v.setInt32(at + 20, 41_604);
  v.setInt32(at + 24, -88_085);
  v.setUint16(at + 40, 20_662); // 2026-07-27
  v.setUint32(at + 42, 64_200); // 17:50 UTC
  v.setInt16(at + 60, code === 153 ? -320 : -635);
  v.setInt16(at + 62, 5);
  v.setUint32(at + 108, 60);
  const b = at + 120;
  v.setUint16(b + 16, 16);
  v.setUint16(b + 20, gates);
  v.setUint16(b + 28, rows);
  let p = b + 30;
  for (let r = 0; r < rows; r++) {
    v.setUint16(p, gates);
    v.setInt16(p + 2, r * 10);
    v.setInt16(p + 4, 10);
    p += 6;
    for (let g = 0; g < gates; g++) f[p + g] = value(r, g);
    p += gates;
  }
  return f;
}
const whole = (b: Uint8Array) => b;

describe("radar files (NOAA Level III)", () => {
  it("reads the site, the time and the values", () => {
    const s = readLevel3(
      file(153, (r, g) => (r === 90 ? 100 + g : 0)),
      "LOT",
      whole,
    );
    expect(s.kind).toBe("ref");
    expect([s.lat, s.lon]).toEqual([41.604, -88.085]);
    expect(new Date(s.time * 1000).toISOString()).toBe(
      "2026-07-27T17:50:00.000Z",
    );
    // Due east, third gate: -32 dBZ and half a dBZ a step.
    expect(valueAt(s, 90.5, 625)).toBe(-32 + (102 - 2) * 0.5);
    expect(valueAt(s, 45, 625)).toBeNull();
    expect(valueAt(s, 90.5, 99_000)).toBeNull();
  });
  it("keeps the strongest gate when it thins a scan for a small phone", () => {
    const s = readLevel3(
      file(154, (_, g) => [129, 200, 129, 131, 40, 129, 0, 1][g]),
      "LOT",
      whole,
      {
        thin: 2,
      },
    );
    expect(s.gates).toBe(4);
    expect([...s.data.subarray(0, 4)]).toEqual([200, 131, 40, 0]);
  });
  it("refuses what is not a radar file", () => {
    expect(() => readLevel3(new Uint8Array(400), "LOT", whole)).toThrow();
  });
  it("lists an hour's scans by name", () => {
    expect(hourPrefix("LOT", "N0B", Date.UTC(2026, 6, 27, 17) / 1000)).toBe(
      "LOT_N0B_2026_07_27_17_",
    );
    const xml =
      "<Key>LOT_N0B_2026_07_27_17_52_10</Key><Key>LOT_N0B_2026_07_27_17_50_48</Key><Key>junk</Key>";
    expect(keysOf(xml).map((k) => k.key.slice(-8))).toEqual([
      "17_50_48",
      "17_52_10",
    ]);
    expect(refOf("LOT_N0B_2026_07_27")).toBeNull();
  });
  it("finds the turn of a couplet and whether there is rain to look at", () => {
    const base: L3Scan = {
      site: "LOT",
      kind: "vel",
      lat: 41.6,
      lon: -88,
      time: 0,
      first: 125,
      spacing: 250,
      gates: 200,
      rows: 720,
      lo: -63.5,
      step: 0.5,
      data: new Uint8Array(200 * 720).fill(129),
    };
    const at: [number, number] = [41.6, -87.76]; // 20 km east
    const c = polar(base, ...at);
    const row = Math.floor(c.az * 2);
    const g = Math.round((c.range - 125) / 250);
    for (let i = 1; i <= 3; i++) {
      base.data[(row - i) * 200 + g] = 2 + (63.5 - 40) / 0.5; // 40 m/s toward
      base.data[(row + i) * 200 + g] = 2 + (63.5 + 35) / 0.5; // 35 m/s away
    }
    expect(spinAt(base, ...at)).toBe(75);
    const wet = {
      ...base,
      kind: "ref" as const,
      lo: -32,
      data: new Uint8Array(200 * 720).fill(150),
    };
    expect(wetShare(wet, ...at, 10)).toBe(1);
    expect(
      wetShare({ ...wet, data: new Uint8Array(200 * 720) }, ...at, 10),
    ).toBe(0);
  });
});

/** Six hours east along a road; a tornado crosses it three hours in, about a mile and a half ahead of the car. */
const T0 = Date.UTC(2026, 6, 27, 15) / 1000;
const drive = (n = 361): FilmChase["track"] =>
  Array.from(
    { length: n },
    (_, i) => [i * 60, 41, -90 + i * 0.011] as [number, number, number],
  );
const chase = (torn: FilmChase["torn"]): FilmChase => ({
  title: "Test",
  day: "2026-07-27",
  tz: "America/Chicago",
  T0,
  miles: 200,
  tornadoes: torn.length,
  strongest: "EF2",
  track: drive(),
  torn,
  meets: [],
});
const near = {
  name: "Near",
  ef: "EF2",
  start: 10_800,
  end: 11_700,
  coords: [
    [-88.05, 40.93],
    [-87.92, 41.02],
  ] as [number, number][],
};
const off = {
  ...near,
  name: "Far",
  coords: [
    [-88, 41.9],
    [-87.9, 41.95],
  ] as [number, number][],
};
const make = (secs = 36, slow = 2, torn = [near]) =>
  buildFilm(chase(torn), { secs, slow, part: "all" })!;

describe("a chase day as a film", () => {
  it("covers the whole drive in order at every speed on offer", () => {
    const len = SCENES.find((s) => s.id === "chase-replay")!.opts!.find(
      (o) => o.key === "len",
    )!;
    expect(len.choices!.length).toBeGreaterThanOrEqual(8);
    for (const [secs] of len.choices!) {
      const f = make(+secs);
      expect(f.n).toBe(Math.round(+secs * HZ) + 1);
      expect(f.time[0]).toBe(0);
      expect(f.time[f.n - 1]).toBeCloseTo(21_600, 3);
      for (let i = 1; i < f.n; i++)
        expect(f.time[i]).toBeGreaterThanOrEqual(f.time[i - 1]);
    }
  });
  it("slows down beside the tornado, more when asked, and never lurches", () => {
    const share = (slow: number) => {
      const f = make(36, slow);
      return (filmAt(f, near.end) - filmAt(f, near.start)) / f.secs;
    };
    expect(share(0)).toBeLessThan(0.08);
    expect(share(2)).toBeGreaterThan(share(0) * 2);
    expect(share(4)).toBeGreaterThan(share(2));
    const f = make();
    for (let i = f.lead * HZ + 2; i < f.n - f.tail * HZ - 2; i++) {
      const a = f.time[Math.round(i)] - f.time[Math.round(i) - 1];
      const b = f.time[Math.round(i) + 1] - f.time[Math.round(i)];
      expect(Math.max(a, b) / Math.max(1e-6, Math.min(a, b))).toBeLessThan(
        1.35,
      );
    }
  });
  it("finds any moment of the chase again", () => {
    const f = make();
    for (const t of [900, 7_200, 11_000, 20_000])
      expect(read(f.time, filmAt(f, t) * HZ)).toBeCloseTo(t, 0);
  });
  it("gives a survey that ends a day late a sensible length", () => {
    const f = make(36, 2, [{ ...near, end: near.start + 87_000 }]);
    expect(f.torn[0].end - f.torn[0].start).toBeLessThan(3_600);
  });
});

describe("the radar it shows", () => {
  const scans = Array.from({ length: 200 }, (_, i) => ({
    site: "LOT",
    key: `k${i}`,
    time: T0 + i * 110,
  }));
  it("is spread over the film, closest together beside the tornado", () => {
    const f = make();
    const got = pickScans(f, scans, 2.8);
    expect(got.length).toBeLessThanOrEqual(Math.ceil(36 * 2.8) + 3);
    const gap = (from: number, to: number) => {
      const t = got.map((x) => x.time - T0).filter((x) => x >= from && x <= to);
      return (t[t.length - 1] - t[0]) / (t.length - 1);
    };
    expect(gap(near.start, near.end)).toBeLessThan(gap(1_000, 7_000));
    expect(gap(near.start, near.end)).toBeLessThanOrEqual(120);
  });
  it("arrives evenly: any first part of the list covers the whole day", () => {
    const s = spread(scans);
    expect([...s].sort((a, b) => a.time - b.time)).toEqual(scans);
    const t = s
      .slice(0, 50)
      .map((x) => x.time)
      .sort((a, b) => a - b);
    for (let i = 1; i < t.length; i++)
      expect(t[i] - t[i - 1]).toBeLessThan(110 * 8);
  });
  it("sits between the scans before and after the film's clock", () => {
    const b = between(scans, T0 + 165)!;
    expect([b.a.key, b.b.key, b.k]).toEqual(["k1", "k2", 0.5]);
    expect(between(scans, T0 - 50)!.k).toBe(0);
    expect(between([], 5)).toBeNull();
  });
  it("hands over to the next radar only when it is clearly nearer", () => {
    const f = make();
    const t = turns(f, (_, lon) =>
      [
        { id: "KAAA", km: Math.abs(lon + 90) * 84 },
        { id: "KBBB", km: Math.abs(lon + 86) * 84 },
      ].sort((a, b) => a.km - b.km),
    );
    expect(t.map((x) => x.site)).toEqual(["AAA", "BBB"]);
    expect(t[0].to).toBe(t[1].from);
  });
  it("moves with the tornado while one is down and with the radar's own estimate otherwise", () => {
    const own = (t: number) => ({
      motion: { e: 20, n: 5 },
      gap: Math.abs(t - 100),
    });
    const fix = [{ e: 10, n: 0, t: 0 }];
    expect(motionAt(100, own, fix)).toEqual({ e: 20, n: 5 });
    expect(motionAt(9_000, own, fix)).toEqual({ e: 10, n: 0 });
    expect(motionAt(0, () => null, [])).toBeNull();
  });
});

describe("the camera", () => {
  const pic = { w: 1080, h: 1350, top: 160, bottom: 280, left: 26, right: 26 };
  it.each(Object.values(CUE.view))(
    "%s glides: no jump between two frames",
    (view) => {
      const f = make();
      const p = buildPath(f, view, pic);
      for (let s = 1; s < f.n; s++) {
        const a = camAt(p, s - 1);
        const b = camAt(p, s);
        const px = 512 * 2 ** b.zoom;
        expect(Number.isFinite(b.x + b.y + b.zoom + b.pitch + b.bearing)).toBe(
          true,
        );
        expect(Math.hypot(b.x - a.x, b.y - a.y) * px).toBeLessThan(75);
        expect(Math.abs(b.zoom - a.zoom)).toBeLessThan(0.2);
        expect(
          Math.abs(((((b.bearing - a.bearing + 540) % 360) + 360) % 360) - 180),
        ).toBeLessThan(6);
        expect(b.pitch).toBeLessThanOrEqual(75);
      }
    },
  );
  it("widens on a day whose tornadoes stayed far off, so they are in the picture", () => {
    const f = make(36, 2, [off]);
    expect(farDay(f)).toBe(true);
    expect(farDay(make())).toBe(false);
    const o = overview(f, pic);
    const room = (pic.h - pic.top - pic.bottom) / 2;
    expect(Math.abs(mercY(41.95) - o.y) * 512 * 2 ** o.zoom).toBeLessThan(room);
    const mid = filmAt(f, (off.start + off.end) / 2) * HZ;
    const cam = camAt(buildPath(f, "director", pic), mid);
    const nearCam = camAt(
      buildPath(make(), "director", pic),
      filmAt(make(), 11_250) * HZ,
    );
    expect(cam.zoom).toBeLessThan(nearCam.zoom - 1.5);
  });
});

describe("switches recorded while it plays", () => {
  const list = Array.from({ length: MOST_CUES }, (_, i) => ({
    p: i / 40,
    key: i % 2 ? "v" : "O",
  }));
  it("fit the address and come back the same", () => {
    const o = cueOpts(list);
    for (const k of CUE_KEYS) expect(o[k]).toMatch(/^[\w .,:-]{1,40}$/);
    expect(cuesOf(o)).toEqual(list);
    expect(cueOpts([])).toEqual({ cues: "", cuesb: "", cuesc: "" });
  });
  it("apply from their moment on", () => {
    const c = parseCues("v120B300r500nonsense");
    const radar = (p: number) => cueAt(c, CUE.radar, "auto", p);
    expect([radar(0.1).now, radar(0.2).now, radar(0.9).now]).toEqual([
      "auto",
      "vel",
      "ref",
    ]);
    expect(radar(0.52).was).toBe("vel");
    expect(cueAt(c, CUE.view, "director", 0.31).now).toBe("behind");
  });
});

/** A map source as the map library keeps one: tiles in view, tiles kept, requests that take a while. */
class FakeTiles {
  view = new Map<string, { state: string; age: number }>();
  kept = new Map<string, { state: string; age: number }>();
  asked: string[] = [];
  aborted = 0;
  bad = new Set(["57"]);
  /** Unset until the source has answered; until then it is asked for nothing. */
  _sourceLoaded?: boolean;
  private wait = 20;
  _maxTileCacheSize = 0 as number | null;
  _maxTileCacheZoomLevels = 5 as number | null;
  _inViewTiles = {
    getAllIds: () => [...this.view.keys()],
    getTileById: (id: string) => this.view.get(id),
  };
  update(at: { x: number }) {
    if (!this._sourceLoaded) return;
    const want = [String(at.x), String(at.x + 1)];
    for (const id of want)
      if (!this.view.has(id)) {
        const had = this.kept.get(id);
        this.kept.delete(id);
        if (!had) this.asked.push(id);
        this.view.set(id, had ?? { state: "loading", age: 0 });
      }
    this._cleanUpVectorTiles(want);
  }
  _cleanUpVectorTiles(want: unknown) {
    for (const [id, t] of this.view)
      if (!(want as string[]).includes(id)) {
        this.view.delete(id);
        if (t.state === "loaded") this.kept.set(id, t);
        else this.aborted++;
      }
  }
  _reloadTile(id: string, state: string) {
    this.asked.push(id);
    this.view.set(id, { state, age: 0 });
  }
  network() {
    if (!this._sourceLoaded && !--this.wait) this._sourceLoaded = true;
    for (const [id, t] of this.view)
      if (t.state === "loading" && ++t.age > 3) {
        t.state = this.bad.has(id) ? "errored" : "loaded";
        this.bad.delete(id);
      }
  }
}

describe("everything is loaded before it plays", () => {
  let now: ReelState;
  beforeEach(() => {
    vi.useFakeTimers({
      toFake: [
        "performance",
        "Date",
        "setTimeout",
        "clearTimeout",
        "setInterval",
        "clearInterval",
      ],
    });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("has the whole map along the camera's way, dozens at a time, and asks again for a lost piece", () => {
    const tiles = new FakeTiles();
    const m = { style: { tileManagers: { omt: tiles } }, transform: { x: 0 } };
    const fly = new Flight(m as never, "mid");
    const cams = Array.from({ length: 300 }, (_, x) => ({
      x,
      y: 0,
      zoom: 9,
      pitch: 0,
      bearing: 0,
    }));
    fly.plan(cams, cams[0]);
    const aim = (c: { x: number }) => void (m.transform = c);
    let [frames, most] = [0, 0];
    while (!fly.step(aim) && frames++ < 2_000) {
      most = Math.max(
        most,
        [...tiles.view.values()].filter((t) => t.state === "loading").length,
      );
      tiles.network();
      fly.drew();
      vi.advanceTimersByTime(16);
    }
    expect(fly.p).toBe(1);
    expect(frames).toBeLessThan(400);
    expect(most).toBeGreaterThan(12);
    expect(most).toBeLessThanOrEqual(26);
    expect(tiles.aborted).toBe(0);
    // Every piece once, and the lost one once more.
    expect(tiles.asked.length).toBe(302);
    tiles.asked = [];
    for (const c of cams) tiles.update(c);
    expect(tiles.asked).toEqual([]);
    // Room for a whole film's pieces, however small the screen.
    expect(tiles._maxTileCacheSize).toBeGreaterThanOrEqual(500);
    fly.release();
    expect(tiles._maxTileCacheZoomLevels).toBe(5);
    expect(Object.keys(tiles)).not.toContain("_cleanUpVectorTiles");
  });

  it("waits for an archive that is down instead of calling it a day without radar", async () => {
    let down = true;
    vi.stubGlobal("fetch", async (url: string) => {
      if (down) throw new TypeError("network");
      const p = /prefix=(\w+)/.exec(url)?.[1];
      return new Response(
        p
          ? ["04", "19", "34", "49"].map((x) => `<Key>${p}${x}_10</Key>`).join()
          : (file(153, () => 120) as BodyInit),
      );
    });
    const reel = new Reel(true, (s) => (now = s));
    void reel.plan(make(), "none");
    await vi.advanceTimersByTimeAsync(12_000);
    expect(now).toMatchObject({ full: false, trouble: true, want: 0 });
    down = false;
    await vi.advanceTimersByTimeAsync(15_000);
    // Unpacking a scan takes real time, however fast the clock runs here.
    await vi.waitFor(() => expect(now.full).toBe(true), {
      timeout: 4_000,
      interval: 50,
    });
    expect(now.want).toBeGreaterThan(12);
    expect(now).toMatchObject({ full: true, trouble: false, have: now.want });
    reel.close();
  });

  it("runs on a map without one elevation file", () => {
    for (const id of STYLE_IDS) {
      const s = buildStyle("maplibre", id, undefined, { flat: true });
      const kinds = Object.values(s.sources).map((x) => x.type);
      expect(kinds, id).not.toContain("raster-dem");
      for (const l of s.layers)
        if (l.source) expect(s.sources[String(l.source)], l.id).toBeDefined();
    }
    expect(SCENES.find((x) => x.id === "chase-replay")?.flat).toBe(true);
  });
});

describe("the 3D film", () => {
  // Heights: code 2 is the ground, and one more is a thousand feet; the top bit marks "or higher".
  const heights = (value: (row: number, gate: number) => number) =>
    readLevel3(
      file(135, (r, g) => value(r, g) + 2),
      "LOT",
      whole,
    );

  it("reads how high the storms stand, and marks the tower itself", () => {
    const s = heights((r) => (r > 60 && r < 120 ? 45 : 20));
    expect(s.kind).toBe("top");
    expect(valueAt(s, 90, 4_500)).toBe(45);
    const t = topNear(s, s.lat, s.lon)!;
    expect(t.ft).toBe(45);
    expect(t.lon).toBeGreaterThan(s.lon);
    expect(Math.abs(t.lat - s.lat)).toBeLessThan(0.03);
    // "Or higher" is still that height.
    expect(
      valueAt(
        heights(() => 128 + 50),
        10,
        3_500,
      ),
    ).toBe(50);
  });
  it("takes no single stray reading for a storm", () => {
    const s = heights((r, g) => (r === 90 && g === 5 ? 69 : 38));
    expect(topNear(s, s.lat, s.lon)?.ft).toBe(38);
    expect(
      topNear(
        heights(() => 9),
        s.lat,
        s.lon,
      ),
    ).toBeNull();
  });
  it("counts a height that held for two scans, from close enough", () => {
    const top = (min: number, ft: number, km = 110, site = "MKX") => ({
      site,
      time: min * 60,
      ft,
      range: km * 1000,
    });
    // Milwaukee's radar on July 27, 2026: 69 once, from 105 miles away.
    const day = [
      top(37, 65),
      top(49, 64, 129),
      top(55, 63, 127),
      top(80, 60, 148),
      top(87, 69, 169),
      top(94, 63, 161),
      top(42, 57, 142, "LOT"),
    ];
    expect(tallest(day)).toBe(64);
    // Only far ones, only one, none.
    expect(tallest([top(0, 60, 200), top(7, 58, 210)])).toBe(58);
    expect(tallest([top(0, 41)])).toBe(41);
    expect(tallest([])).toBeNull();
    // Two radars, or hours apart, do not back each other up.
    expect(tallest([top(0, 60), top(5, 50), top(90, 60)])).toBe(50);
  });
  it("names the tornado on the ground before one that is over or still to come", () => {
    const at = (dx: number): [number, number][] => [
      [-88 + dx, 41],
      [-88 + dx, 41.05],
    ];
    const { torn } = make(36, 2, [
      { ...near, coords: at(0.05), start: 9_000, end: 9_600 },
      { ...near, coords: at(0.09), start: 9_640, end: 10_400 },
    ]);
    const who = (t: number) => foeAt(torn, 41, -88, t)?.i;
    expect(who(9_300)).toBe(0);
    expect(who(9_700)).toBe(1);
    expect(who(12_000)).toBeUndefined();
  });
  it("writes a survey's file name as a place", () => {
    for (const [from, to] of [
      ["BrownsburgTor", "Brownsburg"],
      ["ParkeCoTor", "Parke County"],
      ["OhioCity, OH", "Ohio City, OH"],
      ["Starke, IN Tornado #1", "Starke, IN"],
      ["Sun River Terrace 2", "Sun River Terrace"],
      ["Melrose OH EF1", "Melrose OH"],
      ["Kankakee - Roselawn", "Kankakee – Roselawn"],
      ["Sweester_Marion, IN", "Sweester – Marion, IN"],
      ["McHenry", "McHenry"],
      ["DeMotte", "DeMotte"],
      ["Victor", "Victor"],
    ])
      expect(placeName(from)).toBe(to);
  });
  it("always has light on a storm, and never jumps from one light to the next", () => {
    const bright = (a: number) => {
      const l = lightAt(a);
      // What a tall storm's top gets: sunlight only above the Earth's own shadow.
      const lit = l.shade > 14 ? 0 : 1;
      return l.sun[1] * lit + l.fill[1];
    };
    for (let a = 60; a >= -60; a -= 0.25) {
      expect(bright(a), `${a}`).toBeGreaterThan(0.12);
      expect(Math.abs(bright(a) - bright(a - 0.25)), `${a}`).toBeLessThan(0.15);
    }
    expect(lightAt(-20).moon).toBe(1);
    expect(lightAt(5).moon).toBe(0);
    expect(lightAt(-20).stars).toBe(1);
  });
  it("flies without a jolt whichever camera is picked", () => {
    const f = make();
    const pic = { w: 1080, h: 1350, top: 0, bottom: 0, left: 0, right: 0 };
    for (const v of [
      "director",
      "behind",
      "top",
      "storm",
      "orbit",
      "whole",
    ] as const) {
      const p = skyPath(f, v, pic);
      // A jolt is a sudden change of speed, not speed itself.
      const jolt = (a: Float64Array, i: number) =>
        Math.abs(a[i + 1] - 2 * a[i] + a[i - 1]);
      for (let i = 1; i < p.n - 1; i++) {
        expect(Number.isFinite(p.x[i] + p.y[i] + p.zoom[i]), v).toBe(true);
        expect(p.pitch[i]).toBeLessThan(80);
        expect(jolt(p.zoom, i), `${v} zoom ${i}`).toBeLessThan(0.02);
        expect(jolt(p.pitch, i), `${v} pitch ${i}`).toBeLessThan(0.5);
      }
    }
    const a = heroCam(f, 0, pic);
    const b = heroCam(f, 1, pic);
    expect(b.zoom).toBeGreaterThan(a.zoom);
    expect(Math.abs(b.bearing - a.bearing)).toBeGreaterThan(20);
  });
});

describe("slow motion at touchdown and at peak strength", () => {
  const slowmo = (secs = 36, more: object = {}, torn = [near]) =>
    buildFilm(chase(torn), {
      secs,
      slow: 2,
      part: "all",
      beats: true,
      ...more,
    })!;
  /** Chase seconds that pass in one second of film. */
  const speed = (f: ReturnType<typeof slowmo>, sec: number) =>
    (read(f.time, (sec + 0.1) * HZ) - read(f.time, (sec - 0.1) * HZ)) / 0.2;

  it("all but stops at both, and runs on between them, at every speed on offer", () => {
    for (const secs of [12, 22, 36, 60, 110]) {
      const f = slowmo(secs);
      expect(f.beats.map((b) => b.kind)).toEqual(["down", "peak"]);
      expect(f.beats[0].t).toBeCloseTo(near.start, -1);
      for (const b of f.beats) {
        expect(filmAt(f, b.t)).toBeCloseTo(b.at, 1);
        expect(speed(f, b.at), `${secs} s, ${b.kind}`).toBeLessThan(12);
        expect(beatAt(f.beats, b.at)?.k).toBe(1);
      }
      // The film is as long as it was asked to be, and covers the whole drive in order.
      expect(f.n).toBe(Math.round(secs * HZ) + 1);
      expect(f.time[f.n - 1]).toBeCloseTo(21_600, 3);
      for (let i = 1; i < f.n; i++)
        expect(f.time[i]).toBeGreaterThanOrEqual(f.time[i - 1]);
      const [a, b] = f.beats;
      const mid = (a.at + a.secs / 2 + b.at - b.secs / 2) / 2;
      expect(beatAt(f.beats, mid), `${secs} s: rain between`).toBeNull();
      expect(speed(f, mid)).toBeGreaterThan(speed(f, a.at) * 5);
    }
    // About a second of it at touchdown and a couple at the peak.
    const [down, peak] = slowmo().beats;
    expect(down.secs).toBeGreaterThan(1.5);
    expect(peak.secs).toBeGreaterThan(2.5);
    expect(make().beats).toEqual([]);
  });
  it("brakes over several frames, never between two", () => {
    const f = slowmo();
    let most = 0;
    for (let i = Math.round(f.lead * HZ) + 2; i < f.n - f.tail * HZ - 2; i++) {
      const a = f.time[i] - f.time[i - 1];
      const b = f.time[i + 1] - f.time[i];
      most = Math.max(most, a / b, b / a);
    }
    expect(most).toBeLessThan(1.8);
  });
  it("goes by the radar for the peak once it has been read", () => {
    expect(slowmo().timed).toBe(false);
    const f = slowmo(36, { peaks: { 0: near.start + 610 } });
    expect(f.timed).toBe(true);
    expect(f.beats[1].t).toBe(near.start + 610);
    // No scan saw it: timed by the survey. Another tornado's peak says nothing about this one.
    expect(slowmo(36, { peaks: { 0: null } }).timed).toBe(true);
    expect(slowmo(36, { peaks: { 3: 9_500 } }).timed).toBe(false);
    // The scans it goes by are the same however long the film is, and all from its life.
    const T0 = f.chase.T0;
    const scans = Array.from({ length: 240 }, (_, i) => ({
      site: "ILN",
      key: `s${i}`,
      time: T0 + i * 90,
    }));
    const [a, b] = [12, 110].map((x) => lifePicks(slowmo(x), scans).get(0)!);
    expect(a.map((p) => p.key)).toEqual(b.map((p) => p.key));
    expect(a.length).toBeGreaterThan(3);
    expect(a.length).toBeLessThanOrEqual(26);
    for (const p of a) {
      expect(p.time - T0).toBeGreaterThanOrEqual(near.start);
      expect(p.time - T0).toBeLessThanOrEqual(near.end);
    }
    // A day without a tornado has nothing to slow down for.
    expect(slowmo(36, {}, []).beats).toEqual([]);
    expect(slowmo(36, {}, []).timed).toBe(true);
  });
  it("holds still on the very moment, not minutes to either side of it", () => {
    for (const secs of [12, 36, 110]) {
      const f = slowmo(secs);
      for (const b of f.beats)
        for (const side of [-1, 1]) {
          const edge = read(f.time, (b.at + side * (b.secs / 2 - 0.1)) * HZ);
          expect(Math.abs(edge - b.t), `${secs} s, ${b.kind}`).toBeLessThan(60);
        }
    }
  });
  it("keeps to its share of the film on a day with many, each with room to be read", () => {
    const many = Array.from({ length: 8 }, (_, i) => ({
      ...near,
      name: `T${i}`,
      start: 9_000 + i * 700,
      end: 9_400 + i * 700,
    }));
    const f = slowmo(60, {}, many);
    expect(f.beats.length).toBeGreaterThanOrEqual(4);
    expect(f.beats.reduce((s, b) => s + b.secs, 0)).toBeLessThan(
      (f.secs - f.lead - f.tail) * 0.45,
    );
    for (let i = 1; i < f.beats.length; i++)
      expect(
        f.beats[i].at - f.beats[i - 1].at,
        `rain between ${i - 1} and ${i}`,
      ).toBeGreaterThan((f.beats[i].secs + f.beats[i - 1].secs) / 2 + 0.8);
    // Two at once: the stronger one has the moment.
    const both = slowmo(36, {}, [
      { ...near, ef: "EF0" },
      { ...near, ef: "EF4" },
    ]);
    expect(both.beats.length).toBe(2);
    expect(both.beats.every((b) => both.torn[b.i].ef === "EF4")).toBe(true);
    // The one the day is named after comes before a stronger one.
    const day = {
      ...chase([
        { ...near, name: "Lima – Kenton", ef: "EF1" },
        { ...near, name: "Dola", ef: "EF4" },
      ]),
      title: "Lima - Kenton",
    };
    const own = buildFilm(day, {
      secs: 22,
      slow: 2,
      part: "all",
      beats: true,
    })!;
    expect(own.beats.every((b) => own.torn[b.i].ef === "EF1")).toBe(true);
  });
  it("can be switched to in mid film, and is on offer in both films", () => {
    expect(parseCues("m250")).toEqual([{ key: "m", p: 0.25 }]);
    expect(CUE.radar.m).toBe("beat");
    for (const id of ["chase-replay", "chase-storm"]) {
      const s = SCENES.find((x) => x.id === id)!;
      const radar = s.opts!.find((o) => o.key === "radar")!;
      expect(radar.choices!.map((c) => c[0])).toEqual([
        "auto",
        "ref",
        "vel",
        "half",
        "beat",
        "off",
      ]);
      expect(s.live).toContain("aim");
      expect(s.opt).toHaveProperty("aim", "");
    }
  });
  it("has the camera on the tornado in slow motion", () => {
    const pic = { w: 1080, h: 1350, top: 0, bottom: 0, left: 0, right: 0 };
    const f = slowmo();
    for (const path of [buildPath, skyPath]) {
      const p = path(f, "director", pic);
      for (const b of f.beats) {
        const c = camAt(p, b.at * HZ);
        expect(c.pitch).toBeLessThan(62);
        const [lon, lat] = near.coords[0];
        const px = 512 * 2 ** c.zoom;
        if (b.kind === "down") {
          expect(Math.abs((lon + 180) / 360 - c.x) * px).toBeLessThan(500);
          expect(Math.abs(mercY(lat) - c.y) * px).toBeLessThan(500);
        }
      }
    }
  });
});

describe("the wind's colors", () => {
  it("are bright enough to see on a dark map, green in and red out", () => {
    const was = velocityStops();
    const now = brightVelocity(was);
    for (let v = -55; v <= 55; v += 0.5) {
      const c = rampAt(now, v);
      expect(lightness(c.r, c.g, c.b), `${v} m/s`).toBeGreaterThan(48);
      expect(c.a).toBeGreaterThan(0.85);
      if (v <= -4) expect(c.g).toBeGreaterThan(c.r);
      if (v >= 4) expect(c.r).toBeGreaterThan(c.g);
    }
    // What most of a storm's wind is: twice as light as it was.
    for (const v of [-6, 6]) {
      const [a, b] = [rampAt(was, v), rampAt(now, v)];
      expect(lightness(b.r, b.g, b.b)).toBeGreaterThan(
        lightness(a.r, a.g, a.b) * 1.7,
      );
    }
    // Colors that are bright already are left alone.
    expect(rampAt(now, 50)).toEqual(
      rampAt(was, 50).a >= 1 ? rampAt(was, 50) : { ...rampAt(was, 50), a: 1 },
    );
  });
});

describe("the owner's own zoom and angle", () => {
  const cam = { x: 0.25, y: 0.38, zoom: 9, pitch: 60, bearing: 350 };
  const car = { x: 0.2503, y: 0.3801 };
  it("travels in the address and comes back the same", () => {
    const a = parseAim("1.25,-10,35");
    expect(a).toEqual({ zoom: 1.25, tilt: -10, turn: 35, hold: null });
    expect(aimText(a)).toBe("1.25,-10,35");
    const held = { ...a, hold: { zoom: 10.123, tilt: 61.4, turn: -20 } };
    expect(aimText(held)).toBe("1.25,-10,35,10.12,61,340");
    expect(aimText(held)).toMatch(/^[\w .,:-]{1,40}$/);
    for (const none of ["", "x", "1,2", undefined, "0,0,0"])
      expect(aimText(parseAim(none))).toBe("");
    expect(parseAim("99,0,0").zoom).toBe(AIM_MOST.zoom);
  });
  it("goes over what the camera does, about the car", () => {
    expect(aimed(cam, NO_AIM, 1, car)).toBe(cam);
    expect(aimed(cam, parseAim("1,-10,35"), 0, car)).toBe(cam);
    const c = aimed(cam, parseAim("1,-10,35"), 1, car);
    expect([c.zoom, c.pitch, c.bearing]).toEqual([10, 50, 385]);
    // The car keeps its place in the picture.
    expect((car.x - c.x) * 2 ** c.zoom).toBeCloseTo(
      (car.x - cam.x) * 2 ** 9,
      6,
    );
    // It still comes in when the film's camera does.
    expect(aimed({ ...cam, zoom: 11 }, parseAim("1,-10,35"), 1, car).zoom).toBe(
      12,
    );
    // The map leans no farther than it can.
    expect(aimed(cam, parseAim("0,60,0"), 1, car).pitch).toBe(75);
  });
  it("can stay put whatever the camera does", () => {
    const a = parseAim("0.5,0,10,9,40,350");
    for (const c of [cam, { ...cam, zoom: 11, pitch: 20, bearing: 100 }]) {
      const z = aimed(c, a, 1, car);
      expect(z.zoom).toBeCloseTo(9.5);
      expect(z.pitch).toBeCloseTo(40);
      expect(((z.bearing % 360) + 360) % 360).toBeCloseTo(0);
    }
    // The same ground on a smaller picture.
    expect(aimed(cam, a, 1, car, 540).zoom).toBeCloseTo(8.5);
  });
});
