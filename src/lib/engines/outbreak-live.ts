import "server-only";
import TABLE from "@/data/outbreak-analogs.json";
import { PLACES } from "@/lib/geo/places.data";
import { nearestPlace, parsePlaces } from "@/lib/geo/search";
import { spcDays } from "@/lib/archive/spc";
import { forecast, why, type Areas, type Table } from "./outbreak";

/** Outbreak Size Forecast (W2-15): today's SPC tornado outlook against the analog table. */
const UA = { "User-Agent": "StormSync Weather (weather.sswx.space)" };
const STEPS = ["0.02", "0.05", "0.10", "0.15", "0.30", "0.45", "0.60"];
type Feat = {
  properties: Record<string, string | number>;
  geometry: GeoJSON.Geometry | null;
};

async function spc(path: string): Promise<Feat[]> {
  const r = await fetch(
    `https://www.spc.noaa.gov/products/outlook/${path}.lyr.geojson`,
    {
      headers: UA,
      next: { revalidate: 600 },
      signal: AbortSignal.timeout(15000),
    },
  );
  if (!r.ok) throw new Error(`SPC ${r.status}`);
  return ((await r.json()) as { features?: Feat[] }).features ?? [];
}

function ringArea(r: GeoJSON.Position[]) {
  const lat0 = r.reduce((a, p) => a + p[1], 0) / r.length;
  const k = Math.cos((lat0 * Math.PI) / 180) * 111.32;
  let a = 0;
  for (let i = 0; i < r.length; i++) {
    const [x0, y0] = r[i];
    const [x1, y1] = r[(i + 1) % r.length];
    a += x0 * k * (y1 * 110.57) - x1 * k * (y0 * 110.57);
  }
  return Math.abs(a / 2);
}
function polys(g: GeoJSON.Geometry | null): GeoJSON.Position[][][] {
  if (!g) return [];
  if (g.type === "Polygon") return [g.coordinates];
  if (g.type === "MultiPolygon") return g.coordinates;
  return [];
}
/** Area in thousand km² and the area weighted center. */
function measure(g: GeoJSON.Geometry | null) {
  let a = 0;
  let cx = 0;
  let cy = 0;
  for (const p of polys(g)) {
    const outer = ringArea(p[0]);
    const holes = p.slice(1).reduce((s, h) => s + ringArea(h), 0);
    a += outer - holes;
    cx += (p[0].reduce((s, q) => s + q[0], 0) / p[0].length) * outer;
    cy += (p[0].reduce((s, q) => s + q[1], 0) / p[0].length) * outer;
  }
  const w = polys(g).reduce((s, p) => s + ringArea(p[0]), 0);
  return {
    area: Math.max(0, a) / 1000,
    at: w ? ([cx / w, cy / w] as [number, number]) : null,
  };
}

let places: ReturnType<typeof parsePlaces> | null = null;
function placeAt(lon: number, lat: number) {
  places ??= parsePlaces(PLACES);
  const p = nearestPlace(places, lat, lon, 20000);
  return p ? `${p.hit.name}, ${p.hit.st}` : null;
}

export async function outbreakNow(day: 1 | 2) {
  const [torn, cig, sig] = await Promise.all([
    spc(`day${day}otlk_torn`),
    spc(`day${day}otlk_cigtorn`).catch(() => [] as Feat[]),
    spc(`day${day}otlk_sigtorn`).catch(() => [] as Feat[]),
  ]);
  const p0 = torn[0]?.properties ?? {};
  const a = STEPS.map(() => 0) as Areas["a"];
  let core: { at: [number, number]; chance: number } | null = null;
  const shapes: GeoJSON.Feature[] = [];
  for (const f of torn) {
    const i = STEPS.indexOf(String(f.properties.LABEL));
    if (i < 0) continue;
    const m = measure(f.geometry);
    a[i] = Math.max(a[i], m.area);
    if (
      m.at &&
      (!core || i > STEPS.indexOf(`0.${String(core.chance).padStart(2, "0")}`))
    )
      core = { at: m.at, chance: Math.round(+STEPS[i] * 100) };
    if (f.geometry)
      shapes.push({
        type: "Feature",
        geometry: f.geometry,
        properties: { band: i },
      });
  }
  let sigArea = 0;
  for (const f of [...cig, ...sig]) {
    const l = String(f.properties.LABEL);
    if (!/^(SIGN|CIG\d)$/.test(l)) continue;
    const m = measure(f.geometry);
    sigArea = Math.max(sigArea, m.area);
    if (f.geometry)
      shapes.push({
        type: "Feature",
        geometry: f.geometry,
        properties: { band: -1 },
      });
  }
  const valid = String(p0.VALID ?? "");
  const month =
    valid.length >= 6 ? +valid.slice(4, 6) : new Date().getUTCMonth() + 1;
  const x: Areas = { a, sig: sigArea, month };
  const table = (TABLE as unknown as Record<"d1" | "d2", Table>)[`d${day}`];
  const o = forecast(table, x);
  const archive = new Map(spcDays().map((d) => [d.day, d.id] as const));
  return {
    day,
    valid,
    issued: String(p0.ISSUE ?? ""),
    expire: String(p0.EXPIRE ?? ""),
    areas: x,
    through: (TABLE as { through: number }).through,
    zero: table.zero,
    days: table.rows.length,
    core: core && { ...core, place: placeAt(core.at[0], core.at[1]) },
    shapes: {
      type: "FeatureCollection",
      features: shapes,
    } as GeoJSON.FeatureCollection,
    result: o && {
      ...o,
      analogs: o.analogs.map((v) => ({
        ...v,
        place: placeAt(v.lon, v.lat),
        replay: archive.get(v.date) ?? null,
      })),
      why: why(x, o),
    },
  };
}
export type OutbreakNow = Awaited<ReturnType<typeof outbreakNow>>;
