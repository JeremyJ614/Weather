/// <reference lib="webworker" />
import { decodeGrib2, locator, gridSize, type Field } from "@/lib/models/grib2";
import { readIndex } from "@/lib/models/core";
import { indexUrl } from "@/lib/models/tpl";
import { latOf, lonOf, xOf, yOf } from "@/lib/radar/glide";
import { cells, type Cells } from "@/lib/targetfilm/flow";
import type { Box } from "./camera";

/**
 * The studio map's helper (9.1). It makes the ground from public-domain data only (elevation from
 * AWS Terrain Tiles, the whole country's kept on this site, coast, water and roads from Natural Earth, borders from the Census, city
 * lights from NASA) and reads NOAA's forecast fields, all away from the page's own thread.
 */
export type PlateJob = {
  id: number;
  kind: "plate";
  box: Box;
  w: number;
  h: number;
  /** County lines, and roads by the closeness of the view. */
  counties: boolean;
  roads: 0 | 1 | 2;
  /** States to draw from the Census's close-up outlines. */
  states?: string[];
};
export type PlateOut = {
  id: number;
  w: number;
  h: number;
  /** Slope east, slope north, height, and water. */
  ground: Uint8Array;
  /** City lights, border lines and roads. */
  marks: ImageBitmap;
};
export type FieldJob = {
  id: number;
  kind: "field";
  /** Each field: its file, and its line in that file's index. Several are added together. */
  from: [url: string, line: string][];
  box: Box;
  w: number;
  h: number;
  /** From the file's unit to ours: times, plus. */
  to: [number, number];
  /** What the first and last step of a dot stand for. */
  range: [number, number];
  /** Below this there is nothing to draw. */
  least?: number;
  points?: [number, number][];
};
export type FieldOut = {
  id: number;
  w: number;
  h: number;
  /** Two bytes a dot: the value's step, and whether there is one. */
  px: Uint8Array;
  cells: Cells;
  values: (number | null)[];
  /** The strongest value inside the box. */
  top: number;
};
/** Where it snows and where ice falls: two bytes a dot. */
export type TypeJob = {
  id: number;
  kind: "type";
  url: string;
  box: Box;
  w: number;
  h: number;
};
export type TypeOut = { id: number; w: number; h: number; px: Uint8Array };
export type Job = PlateJob | FieldJob | TypeJob;
export type Out = PlateOut | FieldOut | TypeOut | { id: number; error: string };

const DEM = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium";
const LIGHTS =
  "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_Black_Marble/default/2016-01-01/GoogleMapsCompatible_Level8";

const kept = new Map<string, Promise<unknown>>();
function once<T>(key: string, load: () => Promise<T>): Promise<T> {
  let p = kept.get(key) as Promise<T> | undefined;
  if (!p) {
    p = load();
    kept.set(key, p);
    p.catch(() => kept.delete(key));
  }
  return p;
}
/** Our own files: a dropped connection gets two more tries. */
async function again<T>(go: () => Promise<T>): Promise<T> {
  for (let k = 0; ; k++)
    try {
      return await go();
    } catch (e) {
      if (k > 1) throw e;
      await new Promise((ok) => setTimeout(ok, 700 * (k + 1)));
    }
}
const json = <T>(url: string) =>
  once(url, () =>
    again(async () => (await (await sure(fetch(url))).json()) as T),
  );
async function sure(r: Promise<Response>) {
  const a = await r;
  if (!a.ok) throw new Error(`${a.status}`);
  return a;
}

/* ---------- the ground */

type Dem = {
  m: Float32Array;
  W: number;
  H: number;
  x0: number;
  y0: number;
  /** Dots across the whole world at this closeness. */
  k: number;
};

/**
 * The country's own ground and lights, kept on this site (made from the same public files), so
 * the studio opens even where the terrain server can't be reached (2026-12-26: one blocked
 * server took every board down). Its corner on the map, and its dots.
 */
const HOME = { x0: 47 / 360, y0: 0.32013419189680303, w: 2048, h: 1221 };
const HOME_K = HOME.w / (74 / 360);
const homeGround = () =>
  once("home", async (): Promise<Dem> => {
    const px = await dots("/geo/newsroom-ground.webp");
    const m = new Float32Array(HOME.w * HOME.h);
    for (let i = 0, p = 0; i < m.length; i++, p += 4)
      m[i] = px[p] * 256 + px[p + 1] - 11000;
    return { m, W: HOME.w, H: HOME.h, x0: HOME.x0, y0: HOME.y0, k: HOME_K };
  });
/** A picture's exact numbers. */
async function dots(url: string) {
  const r = await again(() => sure(fetch(url)));
  const pic = await createImageBitmap(await r.blob(), {
    colorSpaceConversion: "none",
    premultiplyAlpha: "none",
  });
  const c = new OffscreenCanvas(pic.width, pic.height);
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.drawImage(pic, 0, 0);
  pic.close();
  return g.getImageData(0, 0, c.width, c.height).data;
}
const inHome = (b: Box) =>
  b[0] >= HOME.x0 &&
  b[1] >= HOME.y0 &&
  b[2] <= HOME.x0 + HOME.w / HOME_K &&
  b[3] <= HOME.y0 + HOME.h / HOME_K;

/** How many terrain files came straight from the source, and how many didn't. */
const straight = { ok: 0, no: 0 };
/** One terrain file: from the source, or through this site where the source can't be reached. */
async function terrain(path: string) {
  if (straight.ok || straight.no < 3)
    try {
      const r = await sure(
        fetch(`${DEM}/${path}`, { signal: AbortSignal.timeout(8000) }),
      );
      const b = await r.blob();
      straight.ok++;
      return b;
    } catch {
      straight.no++;
    }
  const r = await sure(
    fetch(`/dem/${path}`, { signal: AbortSignal.timeout(15_000) }),
  );
  return r.blob();
}
/** Runs jobs a few at a time, so none runs out of time waiting for its turn. */
async function few(jobs: (() => Promise<void>)[], n = 6) {
  let i = 0;
  await Promise.all(
    Array.from({ length: n }, async () => {
      while (i < jobs.length) await jobs[i++]();
    }),
  );
}

async function heights(box: Box, w: number): Promise<Dem> {
  const z = Math.max(
    2,
    Math.min(12, Math.round(Math.log2(w / (256 * (box[2] - box[0]))) - 0.2)),
  );
  // The whole country needs nothing from anywhere else.
  const near = inHome(box);
  if (near && z < 6) {
    const home = await homeGround().catch(() => null);
    if (home) return home;
  }
  const n = 2 ** z;
  const x0 = Math.floor(box[0] * n);
  const y0 = Math.max(0, Math.floor(box[1] * n));
  const nx = Math.floor(box[2] * n) - x0 + 1;
  const ny = Math.min(n - 1, Math.floor(box[3] * n)) - y0 + 1;
  const [W, H] = [nx * 256, ny * 256];
  const c = new OffscreenCanvas(W, H);
  const g = c.getContext("2d", { willReadFrequently: true })!;
  const jobs: (() => Promise<void>)[] = [];
  let missed = 0;
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++)
      jobs.push(async () => {
        try {
          const b = await terrain(
            `${z}/${(((x0 + i) % n) + n) % n}/${y0 + j}.png`,
          );
          const pic = await createImageBitmap(b, {
            colorSpaceConversion: "none",
            premultiplyAlpha: "none",
          });
          g.drawImage(pic, i * 256, j * 256);
          pic.close();
        } catch {
          missed++;
        }
      });
  await few(jobs);
  // Where a close-up piece is missing, the country's own ground fills it in, only softer.
  const home = missed ? await homeGround().catch(() => null) : null;
  if (home && near && missed > jobs.length * 0.4) return home;
  const px = g.getImageData(0, 0, W, H).data;
  const m = new Float32Array(W * H);
  const k = n * 256;
  for (let i = 0, p = 0; i < m.length; i++, p += 4) {
    if (px[p + 3]) m[i] = px[p] * 256 + px[p + 1] + px[p + 2] / 256 - 32768;
    else if (home)
      m[i] = heightAt(
        home,
        x0 / n + ((i % W) + 0.5) / k,
        y0 / n + (((i / W) | 0) + 0.5) / k,
      );
  }
  return { m, W, H, x0: x0 / n, y0: y0 / n, k };
}
/** The height at a spot on the map, smoothly between dots (0 off the edge). */
function heightAt({ m, W, H, x0, y0, k }: Dem, x: number, y: number) {
  const gx = (x - x0) * k - 0.5;
  const gy = (y - y0) * k - 0.5;
  if (gx < 0 || gy < 0 || gx > W - 1.001 || gy > H - 1.001) return 0;
  const i = (gy | 0) * W + (gx | 0);
  const fx = gx % 1;
  const fy = gy % 1;
  return (
    (m[i] * (1 - fx) + m[i + 1] * fx) * (1 - fy) +
    (m[i + W] * (1 - fx) + m[i + W + 1] * fx) * fy
  );
}

type Pack = {
  land: number[][];
  lakes: number[][];
  rivers: number[][];
  abroad: number[][];
  borders: number[][];
  roads: Record<string, number[][]>;
};
type Geo = { type: string; coordinates: unknown };
type G2 = OffscreenCanvasRenderingContext2D;

/** Draws packed lines (each point a step from the last, in thousandths of a degree). */
function trace(g: G2, line: number[], from: number, at: At) {
  let [x, y] = [0, 0];
  for (let i = from; i < line.length; i += 2) {
    x += line[i];
    y += line[i + 1];
    const [a, b] = at(x / 1000, y / 1000);
    if (i === from) g.moveTo(a, b);
    else g.lineTo(a, b);
  }
}
type At = (lon: number, lat: number) => [number, number];
function outline(g: G2, geo: Geo, at: At) {
  const walk = (c: unknown) => {
    const a = c as number[][];
    if (typeof a[0]?.[0] === "number") {
      a.forEach(([x, y], i) => {
        const p = at(x, y);
        if (i) g.lineTo(p[0], p[1]);
        else g.moveTo(p[0], p[1]);
      });
    } else (c as unknown[]).forEach(walk);
  };
  walk(geo.coordinates);
}

async function plate(j: PlateJob): Promise<[PlateOut, Transferable[]]> {
  const { w, h, box } = j;
  const at: At = (lon, lat) => [
    ((xOf(lon) - box[0]) / (box[2] - box[0])) * w,
    ((yOf(lat) - box[1]) / (box[3] - box[1])) * h,
  ];
  const wide = (box[2] - box[0]) * 360;
  const [dem, pack, more, lines, county, close] = await Promise.all([
    heights(box, w),
    json<Pack>("/geo/newsroom.json"),
    j.roads === 2
      ? json<{ roads: Pack["roads"] }>("/geo/newsroom-roads.json").catch(
          () => null,
        )
      : null,
    json<{ features: { geometry: Geo }[] }>("/geo/us-lines.json"),
    j.counties && !j.states?.length
      ? json<{ geometry: Geo }>("/geo/us-counties.json")
      : null,
    j.states?.length
      ? json<{
          states: { features: { geometry: Geo }[] };
          counties: { features: { geometry: Geo }[] };
        }>(`/api/maps/area?s=${j.states.join(",")}`).catch(() => null)
      : null,
  ]);

  // Water: everything the coast and the lakes leave.
  const sea = new OffscreenCanvas(w, h);
  const s = sea.getContext("2d", { willReadFrequently: true })!;
  s.fillStyle = "#fff";
  s.fillRect(0, 0, w, h);
  s.fillStyle = "#000";
  s.beginPath();
  for (const r of pack.land) trace(s, r, 0, at);
  s.fill("evenodd");
  s.fillStyle = "#fff";
  s.beginPath();
  for (const r of pack.lakes) trace(s, r, 0, at);
  s.fill("evenodd");
  if (wide < 26) {
    s.strokeStyle = "#fff";
    s.lineJoin = s.lineCap = "round";
    for (const r of pack.rivers) {
      const rank = r[0];
      if (wide > 13 && rank > 1) continue;
      if (wide > 6 && rank > 2) continue;
      s.globalAlpha = rank === 1 ? 0.75 : rank === 2 ? 0.55 : 0.4;
      s.lineWidth =
        Math.max(0.8, ((4.6 - rank) * w) / 2048) * (wide < 5 ? 1.2 : 0.8);
      s.beginPath();
      trace(s, r, 1, at);
      s.stroke();
    }
    s.globalAlpha = 1;
  }
  const wet = s.getImageData(0, 0, w, h).data;

  // Heights where each dot of the plate is.
  const H = new Float32Array(w * h);
  const { m, W } = dem;
  for (let y = 0; y < h; y++) {
    const gy = Math.max(
      0,
      Math.min(
        dem.H - 1.001,
        (box[1] + ((y + 0.5) / h) * (box[3] - box[1]) - dem.y0) * dem.k - 0.5,
      ),
    );
    const y0 = gy | 0;
    const fy = gy - y0;
    for (let x = 0; x < w; x++) {
      const gx = Math.max(
        0,
        Math.min(
          W - 1.001,
          (box[0] + ((x + 0.5) / w) * (box[2] - box[0]) - dem.x0) * dem.k - 0.5,
        ),
      );
      const x0 = gx | 0;
      const fx = gx - x0;
      const i = y0 * W + x0;
      H[y * w + x] =
        (m[i] * (1 - fx) + m[i + 1] * fx) * (1 - fy) +
        (m[i + W] * (1 - fx) + m[i + W + 1] * fx) * fy;
    }
  }
  // The big shapes of the land, for a second, softer light over the fine one.
  const soft = blur(H, w, h, Math.max(3, Math.round(w / 190)));
  const lat = latOf((box[1] + box[3]) / 2);
  const meters =
    ((box[2] - box[0]) * 40_075_016 * Math.cos((lat * Math.PI) / 180)) / w;
  // Relief is shown taller the wider the view, as on any atlas.
  const tall = 1.1 * Math.pow(meters / 90, 0.62);
  const ground = new Uint8Array(w * h * 4);
  const enc = (v: number) => Math.round(127.5 + 127 * (v / (1 + Math.abs(v))));
  for (let y = 0; y < h; y++) {
    const up = Math.max(0, y - 1) * w;
    const dn = Math.min(h - 1, y + 1) * w;
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const l = x ? -1 : 0;
      const r = x < w - 1 ? 1 : 0;
      const dry = wet[i * 4] < 128;
      const k = (dry ? tall : tall * 0.35) / (2 * meters);
      const sx =
        (H[i + r] - H[i + l]) * k + (soft[i + r] - soft[i + l]) * k * 1.6;
      const sy =
        (H[up + x] - H[dn + x]) * k + (soft[up + x] - soft[dn + x]) * k * 1.6;
      const e = H[i];
      const p = i * 4;
      ground[p] = enc(sx);
      ground[p + 1] = enc(sy);
      ground[p + 2] =
        dry || e > 0
          ? 56 + 199 * Math.sqrt(Math.min(1, Math.max(0, e) / 4400))
          : 55 * (1 - Math.sqrt(Math.min(1, -e / 6000)));
      ground[p + 3] = wet[p];
    }
  }

  // Lights in red, borders in green, roads in blue: one picture for all three.
  const art = new OffscreenCanvas(w, h);
  const g = art.getContext("2d")!;
  g.fillStyle = "#000";
  g.fillRect(0, 0, w, h);
  await lights(g, box, w, h).catch(() => {});
  g.globalCompositeOperation = "lighter";
  g.lineJoin = g.lineCap = "round";
  const u = w / 2048;
  if (j.roads) {
    const draw = (set: Pack["roads"], color: string, width: number) => {
      g.strokeStyle = color;
      g.lineWidth = width * u;
      g.beginPath();
      for (const q of Object.values(set)) for (const r of q) trace(g, r, 0, at);
      g.stroke();
    };
    if (more) draw(more.roads, "rgb(0,0,96)", 1.8);
    draw(pack.roads, "rgb(0,0,235)", j.roads === 2 ? 4.2 : 2);
  }
  const stroke = (shapes: Geo[], color: string, width: number) => {
    g.strokeStyle = color;
    g.lineWidth = width * u;
    g.beginPath();
    for (const x of shapes) outline(g, x, at);
    g.stroke();
  };
  if (county) stroke([county.geometry], "rgb(0,74,0)", 1.4);
  if (close) {
    stroke(
      close.counties.features.map((f) => f.geometry),
      "rgb(0,82,0)",
      1.7,
    );
    stroke(
      close.states.features.map((f) => f.geometry),
      "rgb(0,230,0)",
      3,
    );
  } else
    stroke(
      lines.features.map((f) => f.geometry),
      "rgb(0,225,0)",
      wide > 26 ? 2 : 2.8,
    );
  g.strokeStyle = "rgb(0,150,0)";
  g.lineWidth = 1.8 * u;
  g.beginPath();
  for (const r of pack.abroad) trace(g, r, 0, at);
  g.stroke();
  g.strokeStyle = "rgb(0,235,0)";
  g.lineWidth = 2.8 * u;
  g.beginPath();
  for (const r of pack.borders) trace(g, r, 0, at);
  g.stroke();
  const marks = art.transferToImageBitmap();
  return [{ id: j.id, w, h, ground, marks }, [ground.buffer, marks]];
}

async function lights(g: G2, box: Box, w: number, h: number) {
  const z = Math.max(
    2,
    Math.min(8, Math.round(Math.log2(w / (256 * (box[2] - box[0]))) - 0.4)),
  );
  const n = 2 ** z;
  const k = w / (box[2] - box[0]);
  const side = k / n;
  // The country's lights from this site first; a close-up is then sharpened with NASA's own.
  if (inHome(box)) {
    const r = await again(() => sure(fetch("/geo/newsroom-lights.webp"))).catch(
      () => null,
    );
    if (r) {
      const pic = await createImageBitmap(await r.blob());
      const s = k / HOME_K;
      g.imageSmoothingQuality = "high";
      g.drawImage(
        pic,
        (HOME.x0 - box[0]) * k,
        (HOME.y0 - box[1]) * k,
        HOME.w * s,
        HOME.h * s,
      );
      pic.close();
    }
  }
  const jobs: (() => Promise<void>)[] = [];
  let missed = 0;
  if (!inHome(box) || z > 6)
    for (let y = Math.floor(box[1] * n); y <= Math.floor(box[3] * n); y++)
      for (let x = Math.floor(box[0] * n); x <= Math.floor(box[2] * n); x++) {
        if (y < 0 || y >= n) continue;
        jobs.push(async () => {
          // A server that isn't answering is left alone after a few tries.
          if (missed > 5) return;
          try {
            const r = await sure(
              fetch(`${LIGHTS}/${z}/${y}/${((x % n) + n) % n}.png`, {
                signal: AbortSignal.timeout(6000),
              }),
            );
            const pic = await createImageBitmap(await r.blob());
            g.drawImage(
              pic,
              (x / n - box[0]) * k,
              (y / n - box[1]) * k,
              side + 0.6,
              side + 0.6,
            );
            pic.close();
          } catch {
            missed++;
          }
        });
      }
  await few(jobs);
  // Only the red channel is the lights'.
  g.globalCompositeOperation = "multiply";
  g.fillStyle = "#f00";
  g.fillRect(0, 0, w, h);
  g.globalCompositeOperation = "source-over";
}

/** Two running means each way: close to a soft blur, at a cost that doesn't grow with its reach. */
function blur(a: Float32Array, w: number, h: number, r: number) {
  let from = a;
  for (let pass = 0; pass < 2; pass++) {
    const x1 = new Float32Array(a.length);
    for (let y = 0; y < h; y++) {
      let sum = 0;
      const o = y * w;
      for (let x = -r; x <= r; x++)
        sum += from[o + Math.min(w - 1, Math.max(0, x))];
      for (let x = 0; x < w; x++) {
        x1[o + x] = sum / (2 * r + 1);
        sum +=
          from[o + Math.min(w - 1, x + r + 1)] - from[o + Math.max(0, x - r)];
      }
    }
    const y1 = new Float32Array(a.length);
    for (let x = 0; x < w; x++) {
      let sum = 0;
      for (let y = -r; y <= r; y++)
        sum += x1[Math.min(h - 1, Math.max(0, y)) * w + x];
      for (let y = 0; y < h; y++) {
        y1[y * w + x] = sum / (2 * r + 1);
        sum +=
          x1[Math.min(h - 1, y + r + 1) * w + x] -
          x1[Math.max(0, y - r) * w + x];
      }
    }
    from = y1;
  }
  return from;
}

/* ---------- NOAA's forecast fields */

async function record(url: string, line: string): Promise<Field> {
  return once(`${url}|${line}`, async () => {
    const list = await once(`${url}|index`, async () =>
      readIndex(
        url,
        await (
          await sure(
            fetch(indexUrl(url), { signal: AbortSignal.timeout(15_000) }),
          )
        ).text(),
      ),
    );
    const re = new RegExp(line);
    const hit = list.find(({ l }) => re.test(l));
    if (!hit) throw new Error(`no record ${line}`);
    const r = await sure(
      fetch(url, {
        headers: { Range: `bytes=${hit.a}-${hit.b}` },
        cache: "no-store",
        signal: AbortSignal.timeout(40_000),
      }),
    );
    return decodeGrib2(new Uint8Array(await r.arrayBuffer()));
  });
}
/** Reads a field at the plate's dots, smoothly. */
function resample(
  f: Field,
  box: Box,
  w: number,
  h: number,
  put: (i: number, v: number) => void,
) {
  const at = locator(f.grid);
  const [gw, gh] = gridSize(f.grid);
  const v = f.values;
  for (let y = 0; y < h; y++) {
    const lat = latOf(box[1] + ((y + 0.5) / h) * (box[3] - box[1]));
    for (let x = 0; x < w; x++) {
      const lon = lonOf(box[0] + ((x + 0.5) / w) * (box[2] - box[0]));
      const [fi, fj] = at(lat, lon);
      if (!(fi >= 0 && fj >= 0 && fi < gw - 1 && fj < gh - 1)) {
        put(y * w + x, NaN);
        continue;
      }
      const i = fi | 0;
      const k = fj | 0;
      const [a, b] = [fi - i, fj - k];
      const o = k * gw + i;
      put(
        y * w + x,
        (v[o] * (1 - a) + v[o + 1] * a) * (1 - b) +
          (v[o + gw] * (1 - a) + v[o + gw + 1] * a) * b,
      );
    }
  }
}

async function field(j: FieldJob): Promise<[FieldOut, Transferable[]]> {
  const parts = await Promise.all(
    j.from.map(([url, line]) => record(url, line)),
  );
  const first = parts[0];
  const values = first.values.slice();
  for (const p of parts.slice(1))
    for (let i = 0; i < values.length; i++) values[i] += p.values[i];
  const [by, plus] = j.to;
  for (let i = 0; i < values.length; i++) values[i] = values[i] * by + plus;
  const f = { grid: first.grid, values };
  const px = new Uint8Array(j.w * j.h * 2);
  const flat = new Uint8Array(j.w * j.h);
  const [lo, hi] = j.range;
  let top = -Infinity;
  resample(f, j.box, j.w, j.h, (i, v) => {
    if (!Number.isFinite(v) || (j.least !== undefined && v < j.least)) return;
    if (v > top) top = v;
    const s = Math.max(1, Math.min(255, 1 + ((v - lo) / (hi - lo)) * 254));
    px[i * 2] = flat[i] = s;
    px[i * 2 + 1] = 255;
  });
  const at = locator(f.grid);
  const [gw, gh] = gridSize(f.grid);
  const read = ([lat, lon]: [number, number]) => {
    const [fi, fj] = at(lat, lon);
    const i = Math.round(fi);
    const k = Math.round(fj);
    if (!(i >= 0 && k >= 0 && i < gw && k < gh)) return null;
    const v = values[k * gw + i];
    return Number.isFinite(v) ? v : null;
  };
  const c = cells(flat, j.w, j.h);
  return [
    {
      id: j.id,
      w: j.w,
      h: j.h,
      px,
      cells: c,
      values: (j.points ?? []).map(read),
      top,
    },
    [px.buffer, c.d.buffer],
  ];
}

async function kinds(j: TypeJob): Promise<[TypeOut, Transferable[]]> {
  const [snow, pellets, glaze] = await Promise.all([
    record(j.url, ":CSNOW:surface:"),
    record(j.url, ":CICEP:surface:").catch(() => null),
    record(j.url, ":CFRZR:surface:").catch(() => null),
  ]);
  const px = new Uint8Array(j.w * j.h * 2);
  const put = (q: number) => (i: number, v: number) => {
    if (v > 0)
      px[i * 2 + q] = Math.min(255, px[i * 2 + q] + Math.round(v * 255));
  };
  resample(snow, j.box, j.w, j.h, put(0));
  if (pellets) resample(pellets, j.box, j.w, j.h, put(1));
  if (glaze) resample(glaze, j.box, j.w, j.h, put(1));
  return [{ id: j.id, w: j.w, h: j.h, px }, [px.buffer]];
}

self.onmessage = async (e: MessageEvent<Job>) => {
  const j = e.data;
  try {
    const [out, move] = await (j.kind === "plate"
      ? plate(j)
      : j.kind === "field"
        ? field(j)
        : kinds(j));
    self.postMessage(out, { transfer: move });
  } catch (err) {
    self.postMessage({ id: j.id, error: String(err) } satisfies Out);
  }
};
