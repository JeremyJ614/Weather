import { tally } from "@/lib/radar/glide";
import {
  cityValues,
  loadFieldFrom,
  sampleAt,
  paintIndex,
  pngFile,
  pngRows,
  type Recipe,
  FADES,
  SHADES,
} from "@/lib/models/core";
import type { Field } from "@/lib/models/grib2";
import { MRMS, readMrms, type Want } from "@/lib/radar/mrms";
import { cells } from "@/lib/targetfilm/flow";
import { gpuIndex } from "./gpu";

/** One frame to draw: the model file (its index sits next to it), the field and the box. */
export type FrameJob = {
  id: number;
  url: string;
  /** A second place to read the same file from (the Euro). */
  url2?: string;
  /** The forecast hour, for a field that adds up a window of hours. */
  fh?: number;
  recipe: Recipe;
  colors: string[];
  box: number[];
  width: number;
  /** Also return the city values (a full frame, not a zoomed redraw). */
  cities: boolean;
  /** Places [lat, lon] to read the field at (videos print each city's own number); null where the map draws nothing. */
  points?: [number, number][];
};

const get = (url: string, init?: RequestInit) => fetch(url, init);

/**
 * What this worker has read lately, so a zoomed redraw, a color change, a step back or another
 * tab reuses the download: whole fields, and MRMS files as NOAA packs them. One budget for all of
 * it, by size; the longest unused goes first.
 */
const pool = new Map<string, { p: Promise<unknown>; size: number }>();
const nav = globalThis.navigator as
  { deviceMemory?: number; userAgent?: string } | undefined;
const ROOM = /Android|iPhone|iPad|Mobile/.test(nav?.userAgent ?? "")
  ? 32e6
  : (nav?.deviceMemory ?? 4) >= 6
    ? 120e6
    : 48e6;
function kept<T>(k: string, load: () => Promise<T>, sizeOf: (t: T) => number) {
  const hit = pool.get(k);
  if (hit) {
    pool.delete(k);
    pool.set(k, hit);
    return hit.p as Promise<T>;
  }
  const it = { p: load(), size: 0 };
  pool.set(k, it);
  it.p.then(
    (t) => {
      it.size = sizeOf(t);
      let all = 0;
      for (const x of pool.values()) all += x.size;
      for (const [old, x] of pool) {
        if (all <= ROOM) break;
        if (x === it || !x.size) continue;
        all -= x.size;
        pool.delete(old);
      }
    },
    () => pool.delete(k),
  );
  return it.p;
}
const field = (url: string, r: Recipe, fh?: number, url2?: string) =>
  kept(
    // The 15-minute files hold three steps each, so the hour is part of the name.
    `${url}|${r.key}|${fh != null && fh % 1 ? fh : ""}`,
    () => loadFieldFrom(get, url2 ? [url, url2] : [url], r, fh),
    (f) => f.values.byteLength + (f.kinds?.byteLength ?? 0),
  );

/** zlib-wrapped deflate, by the browser's own compressor where it has one. */
export async function deflate(raw: Uint8Array) {
  if (typeof CompressionStream === "function") {
    const s = new Blob([raw as BlobPart])
      .stream()
      .pipeThrough(new CompressionStream("deflate"));
    return new Uint8Array(await new Response(s).arrayBuffer());
  }
  return stored(raw);
}

/** zlib stream of uncompressed blocks: bigger, but every browser can show it. */
function stored(raw: Uint8Array) {
  const blocks = Math.max(1, Math.ceil(raw.length / 65535));
  const out = new Uint8Array(2 + raw.length + blocks * 5 + 4);
  out[0] = 0x78;
  out[1] = 0x01;
  let o = 2;
  for (let b = 0; b < blocks; b++) {
    const part = raw.subarray(b * 65535, (b + 1) * 65535);
    out[o++] = b === blocks - 1 ? 1 : 0;
    out[o++] = part.length & 255;
    out[o++] = part.length >> 8;
    out[o++] = ~part.length & 255;
    out[o++] = (~part.length >> 8) & 255;
    out.set(part, o);
    o += part.length;
  }
  let a = 1;
  let s = 0;
  for (let i = 0; i < raw.length; i++) {
    a = (a + raw[i]) % 65521;
    s = (s + a) % 65521;
  }
  const sum = ((s << 16) | a) >>> 0;
  out.set([sum >>> 24, (sum >>> 16) & 255, (sum >>> 8) & 255, sum & 255], o);
  return out;
}

/** A field painted as a palette PNG. */
async function paint(
  f: Field,
  recipe: Pick<Recipe, "levels" | "full" | "clearAbove">,
  colors: string[],
  box: number[],
  width: number,
) {
  const { idx, pal, w, h } = paintIndex(
    f,
    recipe,
    colors,
    box,
    width,
    undefined,
    gpuIndex,
  );
  const bytes = pngFile(w, h, pal, await deflate(pngRows(w, h, idx)));
  return new Blob([bytes as BlobPart], { type: "image/png" });
}

/** The field's value at each of the places [lat, lon], rounded; null off the grid. */
const readAt = (f: Field, points: [number, number][] | undefined) =>
  points
    ? points.map(([lat, lon]) => {
        const x = sampleAt(f, lat, lon);
        return x === null ? null : Math.round(x * 100) / 100;
      })
    : null;

/** Reads the field from NOAA and draws it as a palette PNG (in the worker, or on the page). */
export async function drawJob(j: Omit<FrameJob, "id">) {
  const f = await field(j.url, j.recipe, j.fh, j.url2);
  return {
    png: await paint(f, j.recipe, j.colors, j.box, j.width),
    cities: j.cities ? cityValues(f, j.recipe) : null,
    values: readAt(f, j.points),
  };
}

/** One MRMS radar map (NOAA's own file) drawn over a box, in its own colors. */
export type RadarJob = {
  id: number;
  /** The file's name in NOAA's bucket. */
  mrms: string;
  want: Omit<Want, "box" | "cols">;
  /** Turns the file's numbers into the ones the levels are in (thousands of feet, inches…). */
  times?: number;
  scale: Pick<Recipe, "levels" | "full" | "clearAbove">;
  colors: string[];
  box: number[];
  width: number;
  /** Places [lat, lon] to read the value at. */
  points?: [number, number][];
};

/** The place [lat, lon] a cell of an MRMS field stands for (rows run north to south). */
function placeOf(f: Field, cell: number): [number, number] | null {
  const g = f.grid;
  if (g.kind !== "latlon") return null;
  const r = (v: number) => Math.round(v * 1000) / 1000;
  return [
    r(g.lat1 - Math.floor(cell / g.ni) * g.dj),
    r(g.lon1 + (cell % g.ni) * g.di),
  ];
}

/** The part of one of NOAA's MRMS files a map needs, kept for the next ask. */
async function radarField(
  j: Pick<RadarJob, "mrms" | "want" | "times" | "box" | "width">,
) {
  const gz = await kept(
    j.mrms,
    async () => {
      const r = await fetch(`${MRMS}/${j.mrms}`, {
        signal: AbortSignal.timeout(30000),
      });
      if (!r.ok) throw new Error(`MRMS ${r.status}`);
      return new Uint8Array(await r.arrayBuffer());
    },
    (b) => b.length,
  );
  return kept(
    `${j.mrms}|${j.box}|${j.width}|${JSON.stringify(j.want)}|${j.times}`,
    async () => {
      const g = await readMrms(gz, { ...j.want, box: j.box, cols: j.width });
      if (j.times)
        for (let i = 0; i < g.values.length; i++) g.values[i] *= j.times;
      return g;
    },
    (g) => g.values.byteLength,
  );
}

export type RawJob = Pick<
  RadarJob,
  "id" | "mrms" | "want" | "times" | "scale" | "box" | "width"
> & { raw: true };
/**
 * The same map as measurements instead of a picture, for the smooth loop (upgrade 7.3): how far
 * along the scale each dot is and whether there is anything there, two bytes a dot.
 */
export async function rawRadar(j: Omit<RawJob, "id">) {
  const f = await radarField(j);
  const { idx, w, h } = paintIndex(
    f,
    j.scale,
    j.scale.levels.map(() => "#ffffff"),
    j.box,
    j.width,
    undefined,
    gpuIndex,
  );
  const px = new Uint8Array(idx.length * 2);
  const gray = new Uint8Array(idx.length);
  for (let i = 0; i < idx.length; i++) {
    const v = idx[i];
    if (!v) continue;
    const low = v - SHADES;
    // Inside the scale, fading in below it, or fading out above it.
    const a =
      low <= 0
        ? 255
        : Math.round((255 * (low <= FADES ? low : low - FADES)) / (FADES + 1));
    const u =
      low <= 0
        ? Math.round(((v - 1) / (SHADES - 1)) * 255)
        : low <= FADES
          ? 0
          : 255;
    px[i * 2] = Math.round((u * a) / 255);
    px[i * 2 + 1] = a;
    if (low <= 0) gray[i] = 24 + Math.round(u * 0.9);
  }
  // How much of each step of the scale it has, for the live key.
  const t = tally(idx, w, h, SHADES);
  return { w, h, px, cells: cells(gray, w, h, 18), tally: t };
}

/** Only reads: what a map says at some places, for the inspector lens and the live key (7.4). */
export type AskJob = { id: number; ask: [number, number][] } & (
  | Pick<RadarJob, "mrms" | "want" | "times" | "box" | "width">
  | Pick<FrameJob, "url" | "recipe" | "fh" | "url2">
);
export async function askField(
  j: { ask: AskJob["ask"] } & (
    | Pick<RadarJob, "mrms" | "want" | "times" | "box" | "width">
    | Pick<FrameJob, "url" | "recipe" | "fh" | "url2">
  ),
) {
  const f =
    "mrms" in j
      ? await radarField(j)
      : await field(j.url, j.recipe, j.fh, j.url2);
  return { read: j.ask.map(([lat, lon]) => sampleAt(f, lat, lon)) };
}

export async function drawRadar(j: Omit<RadarJob, "id">) {
  const f = await radarField(j);
  // The strongest value in the box, so a page can say "nothing right now" instead of a bare map.
  let top = -Infinity;
  let cell = 0;
  for (let i = 0; i < f.values.length; i++)
    if (f.values[i] > top) {
      top = f.values[i];
      cell = i;
    }
  return {
    png: await paint(f, j.scale, j.colors, j.box, j.width),
    top: top === -Infinity ? null : top,
    /** Where the strongest value is, [lat, lon]. */
    at: top === -Infinity ? null : placeOf(f, cell),
    values: readAt(f, j.points),
  };
}

/**
 * Loads `n` things a few at a time and hands them to `take` in order as they arrive, so only a
 * handful are in memory at once. One that fails twice ends the run before it.
 */
async function inOrder<T>(
  n: number,
  load: (i: number) => Promise<T>,
  take: (i: number, t: T) => Promise<void>,
) {
  const have = new Map<number, T | null>();
  let at = 0;
  let next = 0;
  let stop = false;
  let chain = Promise.resolve();
  const eat = async () => {
    while (!stop && have.has(at)) {
      const t = have.get(at);
      have.delete(at);
      if (t == null) {
        stop = true;
        return;
      }
      await take(at, t);
      at++;
    }
  };
  const lane = async () => {
    while (!stop && next < n) {
      const i = next++;
      let t: T | null = null;
      for (let k = 0; k < 2 && !t && !stop; k++)
        try {
          t = await load(i);
        } catch {
          /* tried twice, then the run ends before this one */
        }
      have.set(i, t);
      chain = chain.then(eat);
      await chain;
    }
  };
  await Promise.all([lane(), lane(), lane(), lane()]);
  await chain;
}

const readField = (s: { url: string; recipe: Recipe }) =>
  loadFieldFrom(get, [s.url], s.recipe);

/**
 * Several fields added up, one picture per step: the picture after step k is the sum of steps 0
 * to k. Videos use it for a total that has to be built from the model's own windows (GFS has no
 * running snowfall, only six-hour rain and its snow share). A step NOAA hasn't published ends the
 * series there.
 */
export type SeriesJob = {
  id: number;
  steps: { url: string; recipe: Recipe }[];
  colors: string[];
  box: number[];
  width: number;
  points?: [number, number][];
};

export async function drawSeries(j: Omit<SeriesJob, "id">) {
  const out: { png: Blob; values: (number | null)[] | null }[] = [];
  let total: Float32Array | null = null;
  await inOrder(
    j.steps.length,
    (i) => readField(j.steps[i]),
    async (i, f) => {
      if (!total) total = new Float32Array(f.values.length);
      for (let k = 0; k < total.length; k++) {
        const v = f.values[k];
        if (v === v) total[k] += v;
      }
      const sum: Field = { grid: f.grid, values: total };
      out.push({
        png: await paint(sum, j.steps[i].recipe, j.colors, j.box, j.width),
        values: readAt(sum, j.points),
      });
    },
  );
  return out;
}

/**
 * Change from a base field, one pair of pictures per step: where the field is lower than its base
 * (a cold swing) and where it is higher (a warm swing), each painted on its own ramp so a place
 * that hardly changed stays clear. Also each place's change and the field itself.
 */
export type DiffJob = {
  id: number;
  /** The fields a step is measured against (the same time of day on the first day). */
  bases: { url: string; recipe: Recipe }[];
  steps: { url: string; recipe: Recipe; base: number }[];
  /** How to paint the drop and the rise (levels rise from the smallest change worth a color). */
  cold: {
    recipe: Pick<Recipe, "levels" | "full" | "clearAbove">;
    colors: string[];
  };
  warm: {
    recipe: Pick<Recipe, "levels" | "full" | "clearAbove">;
    colors: string[];
  };
  box: number[];
  width: number;
  points?: [number, number][];
};

export async function drawDiffs(j: Omit<DiffJob, "id">) {
  const bases = await Promise.all(j.bases.map(readField));
  const out: {
    cold: Blob;
    warm: Blob;
    change: (number | null)[] | null;
    now: (number | null)[] | null;
  }[] = [];
  await inOrder(
    j.steps.length,
    (i) => readField(j.steps[i]),
    async (i, f) => {
      const b = bases[j.steps[i].base];
      const n = f.values.length;
      const cool = new Float32Array(n);
      const warm = new Float32Array(n);
      const diff = new Float32Array(n);
      for (let k = 0; k < n; k++) {
        const x = f.values[k] - b.values[k];
        diff[k] = x;
        if (x < 0) cool[k] = -x;
        else if (x > 0) warm[k] = x;
      }
      out.push({
        cold: await paint(
          { grid: f.grid, values: cool },
          j.cold.recipe,
          j.cold.colors,
          j.box,
          j.width,
        ),
        warm: await paint(
          { grid: f.grid, values: warm },
          j.warm.recipe,
          j.warm.colors,
          j.box,
          j.width,
        ),
        change: readAt({ grid: f.grid, values: diff }, j.points),
        now: readAt(f, j.points),
      });
    },
  );
  return out;
}

/**
 * The highest (and lowest) value each place reaches over a day's fields, one picture per day:
 * the week's forecast highs. Days arrive in order; a field NOAA hasn't published ends the run
 * there, and a day with fewer than five of its fields is left out.
 */
export type MaxJob = {
  id: number;
  days: { steps: { url: string; recipe: Recipe }[] }[];
  recipe: Pick<Recipe, "levels" | "full" | "clearAbove">;
  colors: string[];
  box: number[];
  width: number;
  points?: [number, number][];
};

export async function drawMaxima(j: Omit<MaxJob, "id">) {
  const flat = j.days.flatMap((d, di) => d.steps.map((s) => ({ di, s })));
  const out: {
    png: Blob;
    high: (number | null)[] | null;
    low: (number | null)[] | null;
  }[] = [];
  let hi: Float32Array | null = null;
  let lo: Float32Array | null = null;
  let grid: Field["grid"] | null = null;
  let seen = 0;
  let cur = -1;
  const finish = async () => {
    if (hi && lo && grid && seen >= 5 && cur === out.length) {
      out.push({
        png: await paint(
          { grid, values: hi },
          j.recipe,
          j.colors,
          j.box,
          j.width,
        ),
        high: readAt({ grid, values: hi }, j.points),
        low: readAt({ grid, values: lo }, j.points),
      });
    }
    hi = lo = null;
    seen = 0;
  };
  await inOrder(
    flat.length,
    (i) => readField(flat[i].s),
    async (i, f) => {
      if (flat[i].di !== cur) {
        await finish();
        cur = flat[i].di;
      }
      if (!hi || !lo) {
        hi = new Float32Array(f.values.length).fill(-Infinity);
        lo = new Float32Array(f.values.length).fill(Infinity);
      }
      grid = f.grid;
      seen++;
      for (let k = 0; k < hi.length; k++) {
        const v = f.values[k];
        if (v === v) {
          if (v > hi[k]) hi[k] = v;
          if (v < lo[k]) lo[k] = v;
        }
      }
    },
  );
  await finish();
  return out;
}
