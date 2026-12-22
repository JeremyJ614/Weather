import "server-only";
import type { Geometry } from "@/lib/map/geo";
import { MARINE } from "./style";

/**
 * NOAA's live map layer of every watch, warning and advisory, one row per zone. NOAA empties and
 * rebuilds it every two minutes, and for about 20 seconds of each it answers "nothing in effect"
 * (measured 2026-12-22). `zones` tells that apart from a quiet country, so no map, count or TV
 * screen ever says there are no warnings while there are.
 */
const LAYER =
  "https://mapservices.weather.noaa.gov/eventdriven/rest/services/WWA/watch_warn_adv/MapServer/1/query";

export type Zone = {
  properties: { cap_id?: string | null; prod_type?: string | null };
  geometry: Geometry | null;
};

/** The layer is being rebuilt, so it holds nothing at all. */
export class Rebuilding extends Error {}
/** Long enough to sit out a rebuild, for a feed with nothing older to show. */
export const PATIENT = 28_000;

export const quoted = (list: Iterable<string>) =>
  [...list].map((x) => `'${x.replace(/'/g, "''")}'`).join(",");
/** Leaves out products for the open water, about half of the layer. */
export const ON_LAND = `prod_type NOT IN (${quoted(MARINE)})`;

/** One question, sent as a form: a list of alert ids is too long for an address. */
async function ask<T>(form: Record<string, string>): Promise<T> {
  const r = await fetch(LAYER, {
    method: "POST",
    cache: "no-store",
    body: new URLSearchParams(form),
    headers: { "User-Agent": "StormSync Weather (https://weather.sswx.space)" },
    signal: AbortSignal.timeout(20000),
  });
  if (!r.ok) throw new Error(`map service ${r.status}`);
  return (await r.json()) as T;
}

/** Every matching row; the service hands out 4,000 at a time. */
async function read(form: Record<string, string>) {
  const all: Zone[] = [];
  for (;;) {
    const j = await ask<{ features?: Zone[]; exceededTransferLimit?: boolean }>(
      { ...form, resultOffset: String(all.length) },
    );
    const got = j.features ?? [];
    all.push(...got);
    if (!j.exceededTransferLimit || !got.length) return all;
  }
}

export async function zones(
  where: string,
  o: {
    /** Outlines too, generalized this much in degrees (0.04 is about 4 km). */
    shapes?: number;
    /** Only zones touching this box: west, south, east, north. */
    near?: [number, number, number, number];
    /** How long to sit out a rebuild before throwing `Rebuilding`, in ms. */
    wait?: number;
  } = {},
): Promise<Zone[]> {
  const form = {
    where,
    outFields: "cap_id,prod_type",
    returnGeometry: String(o.shapes !== undefined),
    ...(o.shapes !== undefined && {
      maxAllowableOffset: String(o.shapes),
      geometryPrecision: o.shapes < 0.02 ? "4" : "3",
      outSR: "4326",
    }),
    ...(o.near && {
      geometry: o.near.join(","),
      geometryType: "esriGeometryEnvelope",
      spatialRel: "esriSpatialRelIntersects",
      inSR: "4326",
    }),
    f: "geojson",
  };
  const until = Date.now() + (o.wait ?? 0);
  for (;;) {
    const got = await read(form);
    if (got.length) return got;
    const { count } = await ask<{ count?: number }>({
      where: "1=1",
      returnCountOnly: "true",
      f: "json",
    });
    // It holds alerts, so none match, unless it came back between the two questions.
    if (count) return read(form);
    if (Date.now() >= until) throw new Rebuilding("NOAA is rebuilding the map");
    await new Promise((r) => setTimeout(r, 2500));
  }
}
