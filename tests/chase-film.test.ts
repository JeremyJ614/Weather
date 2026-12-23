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
import { lightAt } from "@/lib/chasefilm/light";
import { heroCam, skyPath } from "@/lib/chasefilm/skycam";
import { SCENES } from "@/features/tv/scenes";
import { Flight } from "@/features/chasefilm/flight";
import { Reel, type ReelState } from "@/features/chasefilm/reel";
import { STYLE_IDS, buildStyle } from "@/features/map/styles";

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
