import { dbzColor, dbzOf } from "@/lib/radar/n0q";
import { colorOf } from "@/lib/warnings/style";
import { pick } from "@/lib/colors/pick";
import { readMapConfig } from "@/features/map/config";
import type { Mark, Warn } from "./types";
import { across, boxOf, type View } from "./view";

const TILE = 256;
const mercX = (lon: number, z: number) => ((lon + 180) / 360) * 2 ** z;
const mercY = (lat: number, z: number) => {
  const r = (Math.max(-85, Math.min(85, lat)) * Math.PI) / 180;
  return ((1 - Math.asinh(Math.tan(r)) / Math.PI) / 2) * 2 ** z;
};
const lonOf = (x: number, z: number) => (x / 2 ** z) * 360 - 180;
const latOf = (y: number, z: number) =>
  (Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / 2 ** z))) * 180) / Math.PI;

export type Echo = {
  dbz: number;
  lat: number;
  lon: number;
  cover: number;
  /** Read near the mosaic's own resolution (about a mile). */
  fine: boolean;
};

/** What the national mosaic covers. */
const MOSAIC = [-126.5, 22.5, -65.5, 50.5];

/**
 * The strongest echo in view and how much of the view has rain or snow on radar (15 dBZ and up),
 * read from the mosaic's own tiles: their colors are an exact scale (lib/radar/n0q.ts).
 * A lone bright pixel is speckle, so the strongest echo needs neighbors nearly as strong.
 */
export async function readEchoes(
  url: (z: number, x: number, y: number) => string,
  view: View,
): Promise<Echo | null> {
  const [w, s, e, n] = boxOf(view).map((v, i) =>
    i < 2 ? Math.max(v, MOSAIC[i]) : Math.min(v, MOSAIC[i]),
  );
  if (e - w < 0.02 || n - s < 0.02) return null;
  let z = 3;
  while (z < 8 && mercX(e, z + 1) - mercX(w, z + 1) <= 4.3) z++;
  const x0 = mercX(w, z);
  const x1 = mercX(e, z);
  const y0 = mercY(n, z);
  const y1 = mercY(s, z);
  const W = Math.round((x1 - x0) * TILE);
  const H = Math.round((y1 - y0) * TILE);
  if (W < 8 || H < 8 || W * H > 4_000_000) return null;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.imageSmoothingEnabled = false;
  const jobs: Promise<boolean>[] = [];
  for (let y = Math.floor(y0); y <= Math.floor(y1); y++)
    for (let x = Math.floor(x0); x <= Math.floor(x1); x++)
      jobs.push(
        fetch(url(z, x, y), { signal: AbortSignal.timeout(9000) })
          .then((r) => (r.ok ? r.blob() : Promise.reject()))
          .then(createImageBitmap)
          .then((b) => {
            g.drawImage(
              b,
              Math.round((x - x0) * TILE),
              Math.round((y - y0) * TILE),
            );
            b.close();
            return true;
          })
          .catch(() => false),
      );
  const got = await Promise.all(jobs);
  // A missing tile could hold the strongest storm: say nothing rather than something wrong.
  if (got.some((x) => !x)) return null;
  const { data } = g.getImageData(0, 0, W, H);
  const v = new Float32Array(W * H).fill(-99);
  let wet = 0;
  let all = 0;
  // Straight lines on the ground are straight on these tiles, so each row is one stretch.
  const shape: View = view.map(([lon, lat]) => [
    (mercX(lon, z) - x0) * TILE,
    (mercY(lat, z) - y0) * TILE,
  ]);
  for (let y = 0; y < H; y++) {
    const r = across(shape, y + 0.5);
    if (!r) continue;
    const to = Math.min(W, Math.ceil(r[1]));
    for (let x = Math.max(0, Math.floor(r[0])); x < to; x++) {
      all++;
      const i = y * W + x;
      const o = i * 4;
      if (data[o + 3] < 200) continue;
      const d = dbzOf(data[o], data[o + 1], data[o + 2]);
      if (d === null) continue;
      v[i] = d;
      if (d >= 15) wet++;
    }
  }
  let best = 14.5;
  let at = -1;
  for (let y = 1; y < H - 1; y++)
    for (let x = 1; x < W - 1; x++) {
      const i = y * W + x;
      if (v[i] <= best) continue;
      let near = 0;
      for (const j of [
        i - W - 1,
        i - W,
        i - W + 1,
        i - 1,
        i + 1,
        i + W - 1,
        i + W,
        i + W + 1,
      ])
        if (v[j] >= v[i] - 10) near++;
      if (near >= 4) {
        best = v[i];
        at = i;
      }
    }
  const cover = wet / Math.max(1, all);
  const fine = z >= 7;
  if (at < 0) return { dbz: 0, lat: 0, lon: 0, cover, fine };
  return {
    dbz: Math.round(best),
    lon: lonOf(x0 + ((at % W) + 0.5) / TILE, z),
    lat: latOf(y0 + (Math.floor(at / W) + 0.5) / TILE, z),
    cover,
    fine,
  };
}

export const echoMark = (e: Echo): Mark => ({
  lon: e.lon,
  lat: e.lat,
  text: `${e.dbz} dBZ`,
  color: dbzColor(e.dbz),
});

const WAYS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];

/** Names a spot by the nearest of the 1,000 largest places: "near Tulsa, OK", "31 mi NW of Tulsa, OK". */
export async function nameSpot(lat: number, lon: number) {
  const { CITIES, miles } = await import("@/lib/geo/cities");
  let best = CITIES[0];
  let bd = Infinity;
  for (const c of CITIES) {
    const d = miles([lat, lon], [c.lat, c.lon]);
    // A big city a little farther off is the name people know.
    const score = d - Math.min(14, Math.log10(Math.max(1, c.pop / 60_000)) * 9);
    if (score < bd) {
      bd = score;
      best = c;
    }
  }
  const d = miles([lat, lon], [best.lat, best.lon]);
  const name = `${best.name}, ${best.st}`;
  if (d > 160) return { name: "", d, text: "" };
  if (d < 9) return { name, d, text: `near ${name}` };
  const a =
    (Math.atan2(
      (lon - best.lon) * Math.cos((lat * Math.PI) / 180),
      lat - best.lat,
    ) *
      180) /
    Math.PI;
  const way = WAYS[Math.round(((a + 360) % 360) / 45) % 8];
  return { name, d, text: `${Math.round(d)} mi ${way} of ${name}` };
}

/** What to call a wide view, by its middle. */
export function areaName([w, s, e, n]: number[]) {
  const lon = (w + e) / 2;
  const lat = (s + n) / 2;
  if (lon < -130 || lon > -64 || lat < 22 || lat > 52) return "";
  if (e - w > 34) return "United States";
  if (lon < -114) return lat > 42 ? "Pacific Northwest" : "West Coast";
  if (lon < -104) return lat > 41 ? "Northern Rockies" : "Four Corners";
  if (lon < -94)
    return lat > 43
      ? "Northern Plains"
      : lat > 37.5
        ? "Central Plains"
        : "Southern Plains";
  if (lon < -83)
    return lat > 41
      ? "Upper Midwest"
      : lat > 36.5
        ? "Ohio Valley"
        : "Mid-South";
  return lat > 40 ? "Northeast" : lat > 35.5 ? "Mid-Atlantic" : "Southeast";
}

const STORM_BASED = [
  "Tornado Warning",
  "Severe Thunderstorm Warning",
  "Flash Flood Warning",
  "Snow Squall Warning",
  "Extreme Wind Warning",
];

/** The storm-based warnings in force, straight from the National Weather Service. */
export async function liveWarnings(): Promise<Warn[]> {
  const r = await fetch(
    `https://api.weather.gov/alerts/active?status=actual&event=${encodeURIComponent(STORM_BASED.join(","))}`,
    {
      headers: { Accept: "application/geo+json" },
      signal: AbortSignal.timeout(9000),
    },
  );
  if (!r.ok) throw new Error(`NWS ${r.status}`);
  type Geo =
    | { type: "Polygon"; coordinates: [number, number][][] }
    | { type: "MultiPolygon"; coordinates: [number, number][][][] };
  const { features } = (await r.json()) as {
    features: {
      geometry: Geo | null;
      properties: { id: string; event: string; sent?: string };
    }[];
  };
  const colors = readMapConfig().colors;
  return features
    .filter((f) => f.geometry)
    .map(({ geometry: g, properties: p }) => ({
      id: p.id,
      event: p.event,
      color: pick(colors, `warn:${p.event}`, colorOf(p.event)),
      rings: g!.type === "Polygon" ? g!.coordinates : g!.coordinates.flat(),
      from: p.sent ? Date.parse(p.sent) : 0,
    }));
}
