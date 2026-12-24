import {
  gridOver,
  shares,
  type Look,
  type Probe,
  type Spot,
} from "@/features/lens/probe";
import { FADES, SHADES, type Recipe } from "@/lib/models/core";
import { yOf } from "@/lib/radar/glide";
import { keyAt } from "@/lib/radar/noaa";
import { meaningOf } from "./meaning";

/**
 * How the inspector lens and the live key read a model map (upgrade 7.4). The number under the
 * finger comes from the model's own field; the graph over the forecast and the key's skyline come
 * from the frames already painted on this device, so neither downloads anything.
 */
export type Mapped = Recipe & {
  label: string;
  unit: string;
  colors: string[];
  kinds?: string[];
};
/** A map of kinds keeps which one it is in the thousands: 2,035 is 35 of the third kind. */
const K = 1000;
const kindOf = (v: number) => Math.floor(v / K);

/** The value at a point along the key (the other way round from `keyAt`). */
export function valueOn(levels: number[], at: number) {
  const x = Math.max(0, Math.min(1, at)) * (levels.length - 1);
  const k = Math.min(levels.length - 2, Math.floor(x));
  return levels[k] + (levels[k + 1] - levels[k]) * (x - k);
}
const tidy = (v: number) => {
  const a = Math.abs(v);
  return (a >= 20 ? Math.round(v) : a >= 1 ? +v.toFixed(1) : +v.toFixed(2))
    .toLocaleString("en-US")
    .replace("-0", a ? "-0" : "0");
};
/** At most this many numbers under a key. */
const TICKS = 9;
export function modelLook(p: Mapped): Look {
  const { levels, kinds = [], unit } = p;
  const n = kinds.length || 1;
  const says = meaningOf(p.label, unit);
  const near = unit.startsWith("°") || unit === "%" ? unit : ` ${unit}`;
  const every = Math.ceil((levels.length - 1) / (TICKS - 1));
  const val = (v: number) => (kinds.length ? v - kindOf(v) * K : v);
  return {
    id: `model-${p.key}-${levels[0]}-${levels.length}`,
    label: p.label,
    unit,
    colors: p.colors,
    ticks: kinds.length
      ? kinds.map((k, i) => ({ at: (i + 0.5) / n, text: k }))
      : levels.flatMap((v, i) =>
          i % every ? [] : [{ at: i / (levels.length - 1), text: `${v}` }],
        ),
    at: (v) =>
      kinds.length ? (kindOf(v) + keyAt(levels, val(v))) / n : keyAt(levels, v),
    high: kinds.length ? (v) => keyAt(levels, val(v)) : undefined,
    whole: kinds.length > 0,
    floor: p.full ? undefined : levels[0],
    text: (v) =>
      kinds.length
        ? `${tidy(val(v))} ${unit}`
        : `${tidy(v)}${unit ? near : ""}`,
    says: kinds.length
      ? (v) =>
          `${kinds[kindOf(v)] ?? "Rain"}: ${(says?.(val(v)) ?? "").toLowerCase()}`
      : says,
  };
}

type Dots = { w: number; h: number; idx: Uint8Array };
const be = (b: Uint8Array, o: number) =>
  ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
/** The painter's own numbers out of a frame: which of the palette's shades each dot has. */
export async function unpaint(png: Uint8Array): Promise<Dots | null> {
  if (typeof DecompressionStream !== "function") return null;
  const [w, h] = [be(png, 16), be(png, 20)];
  // Only our own frames: eight bits a dot, by palette.
  if (png[24] !== 8 || png[25] !== 3) return null;
  const parts: Uint8Array[] = [];
  for (let o = 8; o + 12 <= png.length;) {
    const n = be(png, o);
    const name = String.fromCharCode(...png.subarray(o + 4, o + 8));
    if (name === "IDAT") parts.push(png.subarray(o + 8, o + 8 + n));
    o += n + 12;
  }
  const s = new ReadableStream<BufferSource>({
    start(c) {
      for (const p of parts) c.enqueue(p as BufferSource);
      c.close();
    },
  }).pipeThrough(new DecompressionStream("deflate"));
  const raw = new Uint8Array(await new Response(s).arrayBuffer());
  const idx = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const from = y * (w + 1);
    const f = raw[from];
    const o = y * w;
    if (f > 2) return null;
    for (let x = 0; x < w; x++) {
      const before =
        f === 1 ? (x ? idx[o + x - 1] : 0) : f && y ? idx[o + x - w] : 0;
      idx[o + x] = raw[from + 1 + x] + before;
    }
  }
  return { w, h, idx };
}

type Bounds = Parameters<typeof gridOver>[0];
export type Frames = {
  p: Mapped;
  look: Look;
  /** What the frames are painted over: west, south, east, north. */
  box: number[];
  map: { getBounds: () => Bounds };
  /** When each frame is for (ms). */
  times: number[];
  /** A painted frame's address on this device, once it is here. */
  pic: (k: number) => string | undefined;
  /** The frame on the map, and whether they are playing. */
  at: () => number;
  playing: () => boolean;
  /** The model's own numbers at these places. */
  ask: (k: number, spots: Spot[]) => Promise<(number | null)[]>;
  listen: Probe["listen"];
};
export function modelProbe(d: Frames): Probe {
  const { p, look, box } = d;
  const n = p.kinds?.length ?? 0;
  // The palette: along the ramp, or a ramp to each kind, one after the other.
  const each = n ? Math.floor((SHADES + 2 * FADES) / n) : SHADES;
  /** Where a shade sits on the key: its kind and how far along that kind's ramp. */
  const on = (i: number): [number, number] | null =>
    !i || i > each * Math.max(1, n)
      ? null
      : [Math.floor((i - 1) / each), ((i - 1) % each) / (each - 1)];
  const [top, tall] = [yOf(box[3]), yOf(box[1]) - yOf(box[3])];
  const dot = (f: Dots, lat: number, lon: number) => [
    Math.floor(((lon - box[0]) / (box[2] - box[0])) * f.w),
    Math.floor(((yOf(lat) - top) / tall) * f.h),
  ];

  const kept = new Map<string, Promise<Dots | null>>();
  const frame = (k: number) => {
    const url = d.pic(k);
    if (!url) return Promise.resolve(null);
    let it = kept.get(url);
    if (!it) {
      it = fetch(url)
        .then((r) => r.arrayBuffer())
        .then((b) => unpaint(new Uint8Array(b)))
        .catch(() => null);
      kept.set(url, it);
      if (kept.size > 2) kept.delete(kept.keys().next().value!);
    }
    return it;
  };
  const from = (f: Dots | null, [lat, lon]: Spot) => {
    if (!f) return null;
    const [x, y] = dot(f, lat, lon);
    if (x < 0 || y < 0 || x >= f.w || y >= f.h) return null;
    const q = on(f.idx[y * f.w + x]);
    return q && q[0] * K + valueOn(p.levels, q[1]);
  };
  return {
    look,
    rough: true,
    when: () => d.times[d.at()] ?? 0,
    listen: d.listen,
    clock: (t) =>
      new Date(t).toLocaleString("en-US", {
        weekday: "short",
        hour: "numeric",
      }),
    hint: "Its forecast shows here once a few hours are drawn",
    at: async (spots) => {
      const k = d.at();
      if (!n && !d.playing()) {
        const v = await d.ask(k, spots).catch(() => null);
        if (v) return v;
      }
      const f = await frame(k);
      return spots.map((s) => from(f, s));
    },
    past: (spot, reach) => {
      if (!reach) return null;
      const here = d.times.flatMap((t, k) => (d.pic(k) ? [{ t, k }] : []));
      // A graph is no finer than the screen it is on.
      const by = Math.ceil(here.length / 60);
      return Promise.all(
        here
          .filter((_, i) => i % by === 0)
          .map(async ({ t, k }) => ({ t, v: from(await frame(k), spot) })),
      );
    },
    spread: async () => {
      const f = await frame(d.at());
      if (!f) return undefined;
      const b = d.map.getBounds();
      const [x0, y0] = dot(f, b.getNorth(), b.getWest());
      const [x1, y1] = dot(f, b.getSouth(), b.getEast());
      const by = Math.max(1, Math.floor((x1 - x0) / 220));
      const count = new Uint32Array(256);
      for (let y = Math.max(0, y0); y < Math.min(f.h, y1); y += by)
        for (let x = Math.max(0, x0); x < Math.min(f.w, x1); x += by)
          count[f.idx[y * f.w + x]]++;
      const half = 0.5 / (each - 1);
      const out: [number, number, number][] = [];
      count.forEach((c, i) => {
        const q = c ? on(i) : null;
        if (!q) return;
        const m = Math.max(1, n);
        const [a, z] = [Math.max(0, q[1] - half), Math.min(1, q[1] + half)];
        out.push([(q[0] + a) / m, (q[0] + z) / m, c]);
      });
      return shares(out);
    },
  };
}
