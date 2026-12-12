import {
  cityValues,
  loadFieldFrom,
  sampleAt,
  paintIndex,
  pngFile,
  pngRows,
  type Recipe,
} from "@/lib/models/core";
import type { Field } from "@/lib/models/grib2";

/** One frame to draw: the model file (its .idx sits next to it), the field and the box. */
export type FrameJob = {
  id: number;
  url: string;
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

// The last few fields read, so a zoomed redraw reuses the frame's download.
const fields = new Map<string, Promise<Field>>();
function field(url: string, r: Recipe) {
  const k = `${url}|${r.key}`;
  let f = fields.get(k);
  if (!f) {
    f = loadFieldFrom(get, [url], r);
    fields.set(k, f);
    f.catch(() => fields.delete(k));
    while (fields.size > 3) fields.delete(fields.keys().next().value!);
  }
  return f;
}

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
  const { idx, pal, w, h } = paintIndex(f, recipe, colors, box, width);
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
  const f = await field(j.url, j.recipe);
  return {
    png: await paint(f, j.recipe, j.colors, j.box, j.width),
    cities: j.cities ? cityValues(f, j.recipe) : null,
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
