import "server-only";
import { geoPath } from "@/lib/map/geo";
import { pick } from "@/lib/colors/pick";
import { getColors } from "@/lib/colors/server";
import { activeAlerts } from "@/lib/nws/active";
import { boxOf } from "./aim";
import { classify, type Report } from "./reports";
import { kindOf, type WarnKind } from "@/lib/warnfx";
import { ON_LAND, PATIENT, quoted, Rebuilding, zones } from "./layer";
import { colorOf, isMarine, rankOf, statesOf, tags } from "./style";
import { centroid, zoneAt } from "@/lib/time/zones";

const SEV: Record<string, number> = {
  Extreme: 0,
  Severe: 1,
  Moderate: 2,
  Minor: 3,
};

/** Every active land alert, most dangerous first, with its map polygon if storm-based. */
export async function warningsList() {
  const [feats, colors] = await Promise.all([activeAlerts(), getColors()]);
  const items = feats
    .filter((f) => !isMarine(f.properties.event))
    .map((f) => {
      const p = f.properties;
      const one = (k: string) => p.parameters?.[k]?.[0];
      return {
        id: p.id,
        event: p.event,
        headline: (p.headline ?? "").slice(0, 240),
        area: (p.areaDesc ?? "").slice(0, 400),
        states: statesOf(p.geocode?.UGC),
        severity: p.severity ?? "Unknown",
        sent: p.sent ?? "",
        expires: p.ends ?? p.expires ?? "",
        sender: (p.senderName ?? "").replace(/^NWS /, ""),
        color: pick(colors, `warn:${p.event}`, colorOf(p.event)),
        rank: rankOf(p.event),
        tags: tags({
          tornadoDamageThreat: one("tornadoDamageThreat"),
          tornadoDetection: one("tornadoDetection"),
          thunderstormDamageThreat: one("thunderstormDamageThreat"),
          flashFloodDamageThreat: one("flashFloodDamageThreat"),
          maxHailSize: one("maxHailSize"),
          maxWindGust: one("maxWindGust"),
        }),
        pds: /PARTICULARLY DANGEROUS SITUATION/i.test(p.description ?? ""),
        d: f.geometry ? geoPath(f.geometry, 0.8) : "",
        /** Its polygon's box, for a screen that zooms to it; null for one drawn by county. */
        box: f.geometry ? boxOf(f.geometry) : null,
        // The time zone the warning is local to: its first zone's state, and the polygon's middle where it has one.
        zone: (() => {
          const mid = f.geometry ? centroid(f.geometry) : null;
          return zoneAt(mid?.[1], mid?.[0], p.geocode?.UGC?.[0]?.slice(0, 2));
        })(),
      };
    })
    .sort(
      (a, b) =>
        a.rank - b.rank ||
        (SEV[a.severity] ?? 4) - (SEV[b.severity] ?? 4) ||
        b.sent.localeCompare(a.sent),
    );
  return { at: new Date().toISOString(), items };
}
export type Warning = Awaited<ReturnType<typeof warningsList>>["items"][number];

/** The full text of one alert, loaded when a card is opened. */
export async function warningText(id: string) {
  const r = await fetch(`https://api.weather.gov/alerts/${id}`, {
    headers: {
      "User-Agent": "StormSync Weather (https://weather.sswx.space)",
      Accept: "application/geo+json",
    },
    cache: "no-store",
    signal: AbortSignal.timeout(12000),
  });
  if (!r.ok) throw new Error(`NWS alert ${r.status}`);
  const p = (await r.json()).properties as {
    description?: string;
    instruction?: string;
  };
  return {
    description: (p.description ?? "").slice(0, 6000),
    instruction: (p.instruction ?? "").slice(0, 2000),
  };
}

const stamp = (d: Date) => d.toISOString().slice(0, 16).replace(/[-:T]/g, "");

/** IEM Local Storm Reports for the last `hours`, newest first. */
export async function stormReports(hours: number): Promise<Report[]> {
  const end = new Date();
  return stormReportsBetween(new Date(end.getTime() - hours * 3_600_000), end);
}

/** IEM Local Storm Reports between two times, newest first (the Outlook's grading reads a past day). */
export async function stormReportsBetween(
  start: Date,
  end: Date,
  opts: { revalidate?: number; wait?: number } = {},
): Promise<Report[]> {
  const r = await fetch(
    `https://mesonet.agron.iastate.edu/geojson/lsr.php?sts=${stamp(start)}&ets=${stamp(end)}&fmt=geojson`,
    {
      // A window that ends now has the minute in its URL, so a cached copy is never asked for
      // again: kept out of the runtime cache (every call was a cache write, 2026-12-14). Past
      // windows are read again and stay cached.
      ...(opts.revalidate
        ? { next: { revalidate: opts.revalidate } }
        : { cache: "no-store" as const }),
      signal: AbortSignal.timeout(opts.wait ?? 15000),
    },
  );
  if (!r.ok) throw new Error(`IEM ${r.status}`);
  type Raw = {
    typetext?: string;
    magnitude?: string | number | null;
    unit?: string;
    city?: string;
    county?: string;
    st?: string;
    state?: string;
    source?: string;
    remark?: string;
    valid?: string;
  };
  const d = (await r.json()) as {
    features?: {
      properties?: Raw;
      geometry?: { coordinates?: [number, number] };
    }[];
  };
  const out: Report[] = [];
  for (const f of d.features ?? []) {
    const p = f.properties ?? {};
    const type = (p.typetext ?? "").trim();
    const [lon, lat] = f.geometry?.coordinates ?? [NaN, NaN];
    if (!type || !Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const m =
      p.magnitude === null || p.magnitude === "" ? NaN : Number(p.magnitude);
    out.push({
      kind: classify(type),
      type,
      mag: Number.isFinite(m) ? m : null,
      unit: (p.unit ?? "").trim(),
      city: (p.city ?? "").trim(),
      county: (p.county ?? "").trim(),
      st: (p.st ?? p.state ?? "").trim(),
      lat,
      lon,
      valid: p.valid ?? "",
      remark: (p.remark ?? "").trim().slice(0, 400),
      source: (p.source ?? "").trim(),
    });
  }
  return out.sort((a, b) => b.valid.localeCompare(a.valid));
}

type WarnMap = {
  polys: { c: string; d: string; k?: WarnKind }[];
  legend: { label: string; color: string }[];
};
// The built map, kept in this server for as long as the CDN keeps a copy.
const built = new Map<string, { until: number; v: Promise<WarnMap> }>();
// The last map that built, kept up to 45 minutes for when NOAA's service stumbles or rebuilds.
const good = new Map<string, { at: number; m: WarnMap }>();

/** Every active land watch, warning and advisory area, projected; most dangerous drawn last. */
export function warningMap(only?: "flood"): Promise<WarnMap> {
  const k = only ?? "all";
  const hit = built.get(k);
  if (hit && Date.now() < hit.until) return hit.v;
  const g = good.get(k);
  const last = g && Date.now() - g.at < 45 * 60_000 ? g.m : null;
  // With a recent map in hand nobody waits for a rebuild; without one, waiting beats an error.
  const make = () => buildWarningMap(only, last ? 0 : PATIENT);
  const v = make()
    .catch((e) => (e instanceof Rebuilding ? Promise.reject(e) : make()))
    .then((m) => {
      good.set(k, { at: Date.now(), m });
      return m;
    })
    .catch((e) => {
      built.delete(k);
      if (last) return last;
      throw e;
    });
  built.set(k, { until: Date.now() + 110_000, v });
  return v;
}

/**
 * Outlines already drawn, by NWS alert id. An alert's area never changes (an update is a new
 * alert), so a refresh only asks for the alerts it hasn't drawn yet: a few kilobytes, where the
 * whole layer is 3.6 MB (free limits, 2026-12-22). `n`: how many zones it covers; `d`: each
 * zone's outline on its own, as neighbors in one path could pass for a hole.
 */
type Drawn = { n: number; d: string[] };
const drawn = new Map<string, Drawn>();
/** Alerts per request, and requests at once: a server that just started needs them all. */
const BATCH = 60;
const AT_ONCE = 6;

async function draw(ids: string[], wait: number) {
  const got = new Map<string, Drawn>();
  const list = await zones(`cap_id IN (${quoted(ids)})`, {
    shapes: 0.04,
    wait,
  });
  for (const { properties: p, geometry } of list) {
    if (!p.cap_id) continue;
    const a = got.get(p.cap_id) ?? { n: 0, d: [] };
    a.n++;
    const d = geoPath(geometry);
    if (d) a.d.push(d);
    got.set(p.cap_id, a);
  }
  for (const [id, a] of got) drawn.set(id, a);
}

async function buildWarningMap(
  only: "flood" | undefined,
  wait: number,
): Promise<WarnMap> {
  const [rows, colors] = await Promise.all([
    zones(only === "flood" ? "prod_type LIKE '%Flood%'" : ON_LAND, { wait }),
    getColors(),
  ]);
  const live = new Map<string, { ev: string; n: number }>();
  for (const { properties: p } of rows) {
    const ev = String(p.prod_type ?? "");
    if (!p.cap_id || !ev || isMarine(ev)) continue;
    const a = live.get(p.cap_id);
    if (a) a.n++;
    else live.set(p.cap_id, { ev, n: 1 });
  }
  const fresh = [...live]
    .filter(([id, a]) => drawn.get(id)?.n !== a.n)
    .map(([id]) => id);
  const size = Math.max(BATCH, Math.ceil(fresh.length / AT_ONCE));
  await Promise.all(
    Array.from({ length: Math.ceil(fresh.length / size) }, (_, i) =>
      draw(fresh.slice(i * size, (i + 1) * size), wait),
    ),
  );
  // An alert that ended between the two questions: ask again from the start.
  if (fresh.some((id) => !drawn.has(id))) throw new Error("incomplete");
  if (!only) for (const id of drawn.keys()) if (!live.has(id)) drawn.delete(id);
  const col = (ev: string) => pick(colors, `warn:${ev}`, colorOf(ev));
  const polys = [...live]
    .flatMap(([id, { ev }]) =>
      drawn.get(id)!.d.map((d) => ({
        ev,
        r: rankOf(ev),
        c: col(ev),
        d,
        k: kindOf(ev),
      })),
    )
    .sort((a, b) => b.r - a.r || a.ev.localeCompare(b.ev));
  const legend = [...new Set(polys.map((p) => p.ev))]
    .sort((a, b) => rankOf(a) - rankOf(b) || a.localeCompare(b))
    .map((label) => ({ label, color: col(label) }));
  return {
    polys: polys.map(({ c, d, k }) => (k ? { c, d, k } : { c, d })),
    legend,
  };
}
