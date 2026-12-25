/**
 * The real ground around a place, for the Wind Table: elevation tiles (AWS Open Data's Terrain
 * Tiles, free, straight to the phone, kept by its cache), read into one square of heights.
 */
const DEM = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium";
const EARTH = 40_075_016.686;

export type Ground = {
  /** Cells on a side; row 0 is the north edge. */
  n: number;
  /** Meters above the sea. */
  m: Float32Array<ArrayBuffer>;
  lo: number;
  hi: number;
  /** From the middle to the edge. */
  km: number;
};
const kept = new Map<string, Promise<Ground>>();

export function groundAt(lat: number, lon: number, km = 16, n = 190) {
  const key = `${lat},${lon},${km}`;
  let p = kept.get(key);
  if (!p) {
    p = load(lat, lon, km, n);
    kept.set(key, p);
    p.catch(() => kept.delete(key));
  }
  return p;
}

async function load(
  lat: number,
  lon: number,
  km: number,
  n: number,
): Promise<Ground> {
  const s = Math.sin((lat * Math.PI) / 180);
  const cx = lon / 360 + 0.5;
  const cy = 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI);
  const half = (km * 1000) / (EARTH * Math.cos((lat * Math.PI) / 180));
  const z = Math.min(
    12,
    Math.max(4, Math.ceil(Math.log2((n * 1.15) / (512 * half)))),
  );
  const T = 2 ** z;
  const [x0, x1] = [Math.floor((cx - half) * T), Math.floor((cx + half) * T)];
  const [y0, y1] = [Math.floor((cy - half) * T), Math.floor((cy + half) * T)];
  const c = document.createElement("canvas");
  c.width = (x1 - x0 + 1) * 256;
  c.height = (y1 - y0 + 1) * 256;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  const jobs: Promise<void>[] = [];
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++)
      jobs.push(
        fetch(`${DEM}/${z}/${((x % T) + T) % T}/${y}.png`, {
          signal: AbortSignal.timeout(20_000),
        })
          .then((r) =>
            r.ok ? r.blob() : Promise.reject(new Error(`${r.status}`)),
          )
          .then((b) =>
            createImageBitmap(b, {
              colorSpaceConversion: "none",
              premultiplyAlpha: "none",
            }),
          )
          .then((pic) => {
            g.drawImage(pic, (x - x0) * 256, (y - y0) * 256);
            pic.close();
          }),
      );
  await Promise.all(jobs);
  const { data, width } = g.getImageData(0, 0, c.width, c.height);
  const raw = (x: number, y: number) => {
    const i = (y * width + x) * 4;
    return data[i] * 256 + data[i + 1] + data[i + 2] / 256 - 32768;
  };
  const m = new Float32Array(n * n);
  let [lo, hi] = [Infinity, -Infinity];
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const x = ((cx - half + (2 * half * i) / (n - 1)) * T - x0) * 256;
      const y = ((cy - half + (2 * half * j) / (n - 1)) * T - y0) * 256;
      const [a, b] = [
        Math.min(width - 2, Math.max(0, x | 0)),
        Math.min(c.height - 2, Math.max(0, y | 0)),
      ];
      const [u, v] = [Math.min(1, x - a), Math.min(1, y - b)];
      // Sea floor counts as the sea's surface.
      const h = Math.max(
        0,
        (raw(a, b) * (1 - u) + raw(a + 1, b) * u) * (1 - v) +
          (raw(a, b + 1) * (1 - u) + raw(a + 1, b + 1) * u) * v,
      );
      m[j * n + i] = h;
      lo = Math.min(lo, h);
      hi = Math.max(hi, h);
    }
  return { n, m, lo, hi, km };
}
