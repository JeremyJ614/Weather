import "server-only";
import { DAT_TORNADOES } from "@/lib/dat/tornado";
import type { Track } from "./evidence";

const UA = { "User-Agent": "StormSync Weather (https://weather.sswx.space)" };

/** Tornado damage tracks the NWS surveyed that started in the window (Damage Assessment Toolkit). */
export async function tracksBetween(start: Date, end: Date) {
  const stamp = (ms: number) =>
    `timestamp '${new Date(ms).toISOString().slice(0, 19).replace("T", " ")}'`;
  const q = new URLSearchParams({
    where: `stormdate >= ${stamp(start.getTime() - 86400_000)} AND stormdate < ${stamp(end.getTime() + 86400_000)} AND ${DAT_TORNADOES}`,
    outFields: "efscale,starttime",
    returnGeometry: "true",
    geometryPrecision: "3",
    outSR: "4326",
    resultRecordCount: "2000",
    f: "json",
  });
  const r = await fetch(
    `https://services.dat.noaa.gov/arcgis/rest/services/nws_damageassessmenttoolkit/DamageViewer/FeatureServer/1/query?${q}`,
    {
      headers: UA,
      next: { revalidate: 21600 },
      signal: AbortSignal.timeout(25000),
    },
  );
  if (!r.ok) throw new Error(`surveys ${r.status}`);
  const j = (await r.json()) as {
    error?: unknown;
    features?: {
      attributes: { efscale?: string; starttime?: number };
      geometry?: { paths?: number[][][] };
    }[];
  };
  if (j.error) throw new Error("surveys refused the query");
  return (j.features ?? []).flatMap((f): Track[] => {
    const t = Number(f.attributes.starttime);
    if (!Number.isFinite(t) || t < start.getTime() || t >= end.getTime())
      return [];
    const ef = String(f.attributes.efscale ?? "EFU")
      .toUpperCase()
      .replace(/^F/, "EF");
    const pts = (f.geometry?.paths ?? [])
      .flat()
      .map(([lon, lat]) => ({ lat, lon, ef, t }));
    return pts.length ? [pts] : [];
  });
}
