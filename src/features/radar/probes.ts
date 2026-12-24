import {
  gridOver,
  shares,
  spreadOver,
  type Look,
  type Probe,
  type Spot,
} from "@/features/lens/probe";
import { N0Q_PALETTE_B64 } from "@/features/replay/radar/palette";
import type { Colors } from "@/lib/colors/pick";
import {
  coverFor,
  degrees,
  inView,
  mosaicUrl,
  nearest,
  tilesOf,
  xOf,
  yOf,
  type Cover,
  type View,
} from "@/lib/radar/glide";
import { keyAt, noaaMap, noaaValue, type NoaaMap } from "@/lib/radar/noaa";
import {
  inkSteps,
  siteKeyAt,
  siteStops,
  siteValue,
  type SiteMap,
} from "@/lib/radar/site";
import type { Glider } from "./glide/Glider";
import type { Raster } from "./glide/GlideLayer";
import type { Turn } from "./site/feed";
import { readTurn } from "./site/read";

/**
 * How the inspector lens and the live color key read each kind of radar map (upgrade 7.4): the
 * mosaic from the very tiles the map draws, NOAA's maps from their own files, one radar from its
 * own beams. Nothing here asks the server for anything.
 */

const MIN = 60_000;
const clamp = (v: number) => Math.max(0, Math.min(1, v));

let mosaic: Look | null = null;
/** Iowa State's own colors, 0 to 75 dBZ. */
export function mosaicLook(): Look {
  if (mosaic) return mosaic;
  const bin = atob(N0Q_PALETTE_B64);
  const hex = (i: number) =>
    `#${[0, 1, 2]
      .map((q) =>
        bin
          .charCodeAt(i * 3 + q)
          .toString(16)
          .padStart(2, "0"),
      )
      .join("")}`;
  const { says } = noaaMap("echo-low")!;
  mosaic = {
    id: "mosaic",
    label: "Reflectivity",
    unit: "dBZ",
    colors: Array.from({ length: 76 }, (_, v) => hex((v + 32) * 2)),
    ticks: [10, 20, 30, 40, 50, 60, 70].map((v) => ({
      at: v / 75,
      text: `${v}`,
    })),
    at: (v) => clamp(v / 75),
    floor: 0,
    text: (v) => `${Math.round(v)} dBZ`,
    says: (v) => (v < 5 ? "Drizzle, dust, bugs or birds" : says(v)),
  };
  return mosaic;
}
export const noaaLook = (m: NoaaMap, colors: string[]): Look => ({
  id: m.id,
  label: m.label,
  unit: m.unit === "/s" ? "per second" : m.unit,
  colors,
  ticks: m.ticks.map((t) => ({
    at: keyAt(m.levels, t),
    text:
      m.unit === "/s"
        ? `.${String(t).padStart(3, "0")}`
        : String(t).replace(/^0\./, "."),
  })),
  at: (v) => keyAt(m.levels, v),
  floor: m.levels[0],
  text: (v) => noaaValue(m, v),
  says: m.says,
});
export const siteLook = (m: SiteMap, own?: Colors): Look => ({
  id: m.id,
  label: m.label,
  unit:
    m.moment === "VEL"
      ? "mph: green toward the radar, red away"
      : m.moment === "RHO"
        ? "1 is all alike"
        : m.unit,
  colors: inkSteps(m, siteStops(m, own)),
  ticks: m.ticks.map((t) => ({
    at: siteKeyAt(m, t / m.by),
    text: String(Math.abs(t)).replace(/^0\./, "."),
  })),
  at: (v) => siteKeyAt(m, v),
  floor: m.moment === "VEL" ? undefined : m.lo,
  text: (v) => siteValue(m, v),
  says: m.says,
  zero: m.moment === "VEL" ? 0.5 : 0,
});

type Mp = {
  getZoom: () => number;
  getContainer: () => HTMLElement;
  getBounds: () => Parameters<typeof gridOver>[0];
};
/** What a player has on the map this moment (see `Glider.look`). */
type Eye = () => ReturnType<Glider<Raster>["look"]>;
const viewOf = (mp: Mp): View => {
  const b = mp.getBounds();
  const box = mp.getContainer();
  return {
    box: [
      xOf(b.getWest()),
      yOf(b.getNorth()),
      xOf(b.getEast()),
      yOf(b.getSouth()),
    ],
    zoom: mp.getZoom(),
    w: box.clientWidth,
    h: box.clientHeight,
  };
};
const coverNow = (mp: Mp, eye: Eye): Cover =>
  eye()?.cover ?? coverFor(viewOf(mp));
type Pic = { tally?: Uint16Array; box: number[] };
/**
 * What the pictures on the map counted while they were read, blended between two scans. `at`: the
 * stretch of the key a step of the count stands for.
 */
function counted(
  mp: Mp,
  pics: [Pic | null, number][],
  at: (step: number) => [number, number] | null,
) {
  const view = viewOf(mp).box;
  const out: [number, number, number][] = [];
  let any = false;
  for (const [p, part] of pics) {
    if (!p?.tally || !part) continue;
    any = true;
    inView(p.tally, p.box, view).forEach((n, i) => {
      const x = n ? at(i) : null;
      if (x) out.push([...x, n * part]);
    });
  }
  return any ? shares(out) : undefined;
}
const onMap = (eye: Eye): [Pic | null, number][] => {
  const e = eye();
  return e
    ? [
        [e.a, 1 - e.f],
        [e.b, e.f],
      ]
    : [];
};

type Base = {
  map: Mp;
  /** What the player has, or nothing when it isn't playing. */
  eye: Eye;
  when: () => number;
  listen?: Probe["listen"];
  /** Every scan at hand, oldest first (ms). */
  times: () => number[];
  hint?: string;
};
/** The scans of the hour up to the moment on the map, or the whole loop when it is live. */
const hourOf = (d: Base, live: boolean) => {
  const all = d.times();
  if (live) return all;
  const t = d.when();
  return all.filter((x) => x <= t + MIN && x >= t - 61 * MIN);
};

const KEEP = 90;
/** The last still picture counted for the key. */
let still: (Pic & { key: string }) | null = null;
const had = new Map<string, Uint8Array | null>();
const coming = new Map<string, Promise<Uint8Array | null>>();
/** One tile's measurements, a byte a dot, kept for the next spot in it. */
function tileOf(url: string) {
  let p = coming.get(url);
  if (!p) {
    p = import("./glide/helper")
      .then((h) => h.putTogether({ urls: [url], nx: 1, ny: 1, kind: "ink" }))
      .then((s) => s.px.filter((_, i) => i % 2 === 0))
      .catch(() => null)
      .then((px) => {
        coming.delete(url);
        had.set(url, px);
        if (had.size > KEEP) had.delete(had.keys().next().value!);
        return px;
      });
    coming.set(url, p);
  }
  return p;
}
export function mosaicProbe(d: Base & { live: boolean }): Probe {
  const look = mosaicLook();
  const cell = ([lat, lon]: Spot) => {
    const { z } = coverNow(d.map, d.eye);
    const n = 2 ** z;
    const [x, y] = [xOf(lon) * n, yOf(lat) * n];
    const k = Math.floor((y % 1) * 256) * 256 + Math.floor((x % 1) * 256);
    return {
      url: (t: number) => mosaicUrl(t, z, Math.floor(x), Math.floor(y)),
      value: (px: Uint8Array | null | undefined) =>
        px?.[k] ? -32 + px[k] / 2 : null,
    };
  };
  const scan = () => {
    const t = d.times();
    return t[nearest(t, d.when())] ?? d.when();
  };
  return {
    look,
    when: d.when,
    listen: d.listen,
    hint: d.hint,
    at: (spots) => {
      const t = scan();
      const all = spots.map((p) => {
        const c = cell(p);
        return { c, px: had.get(c.url(t)) };
      });
      if (all.every((x) => x.px !== undefined))
        return all.map((x) => x.c.value(x.px));
      return Promise.all(
        all.map(async ({ c, px }) =>
          c.value(px === undefined ? await tileOf(c.url(t)) : px),
        ),
      );
    },
    past: (spot, reach) => {
      const c = cell(spot);
      const times = hourOf(d, d.live);
      const px = times.map((t) => had.get(c.url(t)));
      if (px.every((x) => x !== undefined))
        return times.map((t, i) => ({ t, v: c.value(px[i]) }));
      if (!reach) return null;
      return Promise.all(
        times.map(async (t, i) => ({
          t,
          v: c.value(px[i] === undefined ? await tileOf(c.url(t)) : px[i]),
        })),
      );
    },
    spread: async () => {
      // Two half steps of the measurement to a count: one whole dBZ.
      const at = (i: number): [number, number] | null =>
        i < 32 ? null : [(i - 32) / 75, (i - 31) / 75];
      const now = counted(d.map, onMap(d.eye), at);
      if (now !== undefined) return now;
      // Nothing is playing: a look at half the size, a few small tiles.
      const net = (navigator as { connection?: { saveData?: boolean } })
        .connection;
      if (net?.saveData) return undefined;
      const c = coverFor(
        viewOf(d.map),
        Math.max(3, coverNow(d.map, d.eye).z - 1),
      );
      const t = scan();
      const key = `${t}|${c.z}|${c.x}|${c.y}|${c.nx}|${c.ny}`;
      if (still?.key !== key) {
        const { putTogether } = await import("./glide/helper");
        const s = await putTogether({
          urls: tilesOf(c, (z, x, y) => mosaicUrl(t, z, x, y)),
          nx: c.nx,
          ny: c.ny,
          kind: "ink",
        });
        still = { key, tally: s.tally, box: c.box };
      }
      return counted(d.map, [[still, 1]], at);
    },
  };
}

export function noaaProbe(
  d: Base & {
    live: boolean;
    m: NoaaMap;
    look: Look;
    /** NOAA's files, one for each of `times`. */
    files: () => { key: string }[];
  },
): Probe {
  const { m, look } = d;
  const ask = async (file: string, spots: Spot[]) => {
    const { askMap } = await import("@/features/models/frames");
    const c = coverNow(d.map, d.eye);
    return askMap({
      mrms: file,
      want: m.want,
      times: m.times,
      box: degrees(c),
      width: Math.min(960, c.nx * 256),
      ask: spots,
    });
  };
  const at = async (spots: Spot[]) => {
    const f = d.files()[nearest(d.times(), d.when())];
    return f ? ask(f.key, spots) : spots.map(() => null);
  };
  return {
    look,
    at,
    when: d.when,
    listen: d.listen,
    hint: d.hint,
    past: (spot, reach) => {
      if (!reach) return null;
      const all = d.times();
      const files = d.files();
      // Only scans already on this device: a graph never downloads an hour by itself.
      const have = d.eye()?.have ?? all;
      const want = hourOf(d, d.live).filter((t) => have.includes(t));
      if (want.length < 3) return Promise.resolve([]);
      return Promise.all(
        want.map(async (t) => ({
          t,
          v: (await ask(files[all.indexOf(t)].key, [spot]))[0] ?? null,
        })),
      );
    },
    spread: () =>
      // The loop's pictures count along the key itself, in 224 even steps, two at a time.
      counted(d.map, onMap(d.eye), (i) => [
        (2 * i - 1.5) / 223,
        (2 * i + 0.5) / 223,
      ]) ?? spreadOver({ at, look }, gridOver(d.map.getBounds())),
  };
}

export function siteProbe(
  d: Base & {
    live: boolean;
    m: SiteMap;
    look: Look;
    radar: { lat: number; lon: number };
    turns: () => Turn[];
    motion: () => [number, number];
  },
): Probe {
  const { m, look, radar } = d;
  const read = (turn: Turn | undefined, [lat, lon]: Spot) => {
    if (!turn) return null;
    const { v, az, miles } = readTurn(turn, m.moment, radar, { lat, lon });
    if (v === null || miles > 285) return null;
    if (!m.relative) return v;
    const [e, n] = d.motion();
    const a = (az * Math.PI) / 180;
    return v - e * Math.sin(a) - n * Math.cos(a);
  };
  const turn = () => {
    const all = d.turns();
    return all[
      nearest(
        all.map((t) => t.at),
        d.when(),
      )
    ];
  };
  const at = (spots: Spot[]) => {
    const t = turn();
    return spots.map((p) => read(t, p));
  };
  return {
    look,
    at,
    when: d.when,
    listen: d.listen,
    hint: d.hint,
    past: (spot) => {
      const t = d.when();
      return d
        .turns()
        .filter((x) => d.live || (x.at <= t + MIN && x.at >= t - 61 * MIN))
        .map((x) => ({ t: x.at, v: read(x, spot) }));
    },
    spread: () => spreadOver({ at, look }, gridOver(d.map.getBounds(), 56)),
  };
}
