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

/** Reads the field from NOAA and draws it as a palette PNG (in the worker, or on the page). */
export async function drawJob(j: Omit<FrameJob, "id">) {
  const f = await field(j.url, j.recipe);
  const { idx, pal, w, h } = paintIndex(f, j.recipe, j.colors, j.box, j.width);
  const bytes = pngFile(w, h, pal, await deflate(pngRows(w, h, idx)));
  return {
    png: new Blob([bytes as BlobPart], { type: "image/png" }),
    cities: j.cities ? cityValues(f, j.recipe) : null,
    values: j.points
      ? j.points.map(([lat, lon]) => {
          const x = sampleAt(f, lat, lon);
          return x === null ? null : Math.round(x * 100) / 100;
        })
      : null,
  };
}

/**
 * Several fields added up, one picture per step: the picture after step k is the sum of steps 0
 * to k. Videos use it for a total that has to be built from the model's own windows (GFS has no
 * running snowfall, only six-hour rain and its snow share). Fields are read a few at a time and
 * added in order as they arrive, so only a handful are in memory at once; a step NOAA hasn't
 * published ends the series there.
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
  const have = new Map<number, Field | null>();
  let total: Float32Array | null = null;
  let at = 0;
  let stop = false;
  const eat = async () => {
    while (!stop && have.has(at)) {
      const f = have.get(at);
      have.delete(at);
      if (!f) {
        stop = true;
        return;
      }
      if (!total) total = new Float32Array(f.values.length);
      for (let k = 0; k < total.length; k++) {
        const v = f.values[k];
        if (v === v) total[k] += v;
      }
      const sum: Field = { grid: f.grid, values: total };
      const { idx, pal, w, h } = paintIndex(
        sum,
        j.steps[at].recipe,
        j.colors,
        j.box,
        j.width,
      );
      const bytes = pngFile(w, h, pal, await deflate(pngRows(w, h, idx)));
      out.push({
        png: new Blob([bytes as BlobPart], { type: "image/png" }),
        values: j.points
          ? j.points.map(([lat, lon]) => {
              const x = sampleAt(sum, lat, lon);
              return x === null ? null : Math.round(x * 100) / 100;
            })
          : null,
      });
      at++;
    }
  };
  let chain = Promise.resolve();
  let next = 0;
  const lane = async () => {
    while (!stop && next < j.steps.length) {
      const i = next++;
      let f: Field | null = null;
      for (let t = 0; t < 2 && !f && !stop; t++)
        try {
          f = await loadFieldFrom(get, [j.steps[i].url], j.steps[i].recipe);
        } catch {
          /* tried twice, then the series ends before this step */
        }
      have.set(i, f);
      chain = chain.then(eat);
      await chain;
    }
  };
  await Promise.all([lane(), lane(), lane(), lane()]);
  await chain;
  return out;
}
