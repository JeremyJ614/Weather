import "server-only";
import { geoPath, serviceLayer } from "@/lib/map/geo";
import { pick } from "@/lib/colors/pick";
import { getColors } from "@/lib/colors/server";
import { activeAlerts } from "@/lib/nws/active";
import { classify, type Report } from "./reports";
import { kindOf, type WarnKind } from "@/lib/warnfx";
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

const WWA =
  "https://mapservices.weather.noaa.gov/eventdriven/rest/services/WWA/watch_warn_adv/MapServer/1";

// The national layer is over Next's 2 MB fetch-cache limit, so keep the built map briefly here.
const built = new Map<string, { at: number; v: Promise<WarnMap> }>();
type WarnMap = {
  polys: { c: string; d: string; k?: WarnKind }[];
  legend: { label: string; color: string }[];
};

/** Every active land watch, warning and advisory area, projected; most dangerous drawn last. */
// The last map that built, kept up to 45 minutes for when NOAA's service stumbles or rebuilds.
const good = new Map<string, { at: number; m: WarnMap }>();

export function warningMap(only?: "flood"): Promise<WarnMap> {
  const k = only ?? "all";
  const hit = built.get(k);
  if (hit && Date.now() - hit.at < 110_000) return hit.v;
  const v = buildWarningMap(only)
    .catch(() => buildWarningMap(only))
    .then((m) => {
      // An empty map is the service mid-rebuild far more often than a quiet country.
      if (!m.polys.length) {
        built.delete(k);
        if (!only) throw new Error("empty");
      }
      good.set(k, { at: Date.now(), m });
      return m;
    })
    .catch((e) => {
      const g = good.get(k);
      if (g && Date.now() - g.at < 45 * 60_000) return g.m;
      throw e;
    });
  built.set(k, { at: Date.now(), v });
  v.catch(() => built.delete(k));
  return v;
}

async function buildWarningMap(only?: "flood"): Promise<WarnMap> {
  const where = only === "flood" ? "prod_type LIKE '%Flood%'" : "1=1";
  const [first, colors] = await Promise.all([
    serviceLayer<{ prod_type?: string }>(WWA, 120, false, where),
    getColors(),
  ]);
  // The service briefly answers with nothing while it rebuilds; never cache that.
  const feats = first.length
    ? first
    : await serviceLayer<{ prod_type?: string }>(WWA, 120, true, where);
  const col = (ev: string) => pick(colors, `warn:${ev}`, colorOf(ev));
  const polys = feats
    .map((f) => {
      const ev = String(f.properties.prod_type ?? "");
      return {
        ev,
        r: rankOf(ev),
        c: col(ev),
        d: geoPath(f.geometry),
        k: kindOf(ev),
      };
    })
    .filter((p) => p.d && p.ev && !isMarine(p.ev))
    .sort((a, b) => b.r - a.r);
  const legend = [...new Set(polys.map((p) => p.ev))]
    .sort((a, b) => rankOf(a) - rankOf(b))
    .map((label) => ({ label, color: col(label) }));
  return {
    polys: polys.map(({ c, d, k }) => (k ? { c, d, k } : { c, d })),
    legend,
  };
}
