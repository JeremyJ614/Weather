/**
 * Survey times that aren't the storm's (Fix it List #44, item 8). Some NWS Damage Assessment
 * Toolkit surveys carry the moment the survey was typed in as the tornado's start, end and storm
 * date (Palm Beach, 21 November 2026: all three read 22 November 5:56 PM, two minutes before the
 * survey was created). The archive then opened a day late and its radar showed a clear sky.
 *
 * Such a time is spotted (start equals end, or the start is within two hours before the survey
 * was created) and replaced: the storm reports along the surveyed path (tornado first, then
 * funnel, waterspout and wind damage), else the tornado or severe thunderstorm warning covering
 * it, on the date the survey's own name gives (or the day before the placeholder).
 */

const LSR = "https://mesonet.agron.iastate.edu/geojson/lsr.geojson";
const SBW = "https://mesonet.agron.iastate.edu/geojson/sbw.geojson";

/** True when a survey's time is the moment it was entered, not the storm's. */
export function placeholderTime(a: {
  starttime?: unknown;
  endtime?: unknown;
  created_date?: unknown;
}): boolean {
  const s = Number(a.starttime);
  const e = Number(a.endtime);
  const c = Number(a.created_date);
  if (!Number.isFinite(s)) return false;
  if (Number.isFinite(e) && e === s) return true;
  return Number.isFinite(c) && c >= s && c - s < 2 * 3600_000;
}

/** "Palm Beach Tornado 11/21/26" → "2026-11-21". */
export function dateHint(eventId: unknown): string | null {
  const m = /(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})\b/.exec(String(eventId ?? ""));
  if (!m) return null;
  const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
  const mo = Number(m[1]);
  const d = Number(m[2]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

const km = (lat1: number, lon1: number, lat2: number, lon2: number) =>
  Math.hypot(
    (lat2 - lat1) * 110.95,
    (lon2 - lon1) * 111.32 * Math.cos((lat1 * Math.PI) / 180),
  );

/** Ray casting: is [lon, lat] inside the ring? */
function inside(pt: [number, number], ring: number[][]) {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (
      yi > pt[1] !== yj > pt[1] &&
      pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi
    )
      c = !c;
  }
  return c;
}

const iso = (t: number) => new Date(t * 1000).toISOString().slice(0, 16) + "Z";
const RANK: Record<string, number> = { T: 0, C: 1, W: 1, D: 2, N: 3, G: 3 };

/**
 * The storm's real time for a survey whose time is a placeholder, in epoch seconds; null when
 * nothing along the path says. `path` is [lon, lat] points; `lengthMi` sets the duration.
 */
export async function resolveTime(
  s: {
    path: [number, number][];
    start: number;
    eventId?: unknown;
    lengthMi?: number;
    /** The survey's office: only its reports and warnings are asked for. */
    wfo?: unknown;
  },
  opts: { signal?: AbortSignal; fetchImpl?: typeof fetch } = {},
): Promise<{
  start: number;
  end: number;
  source: "reports" | "warning";
} | null> {
  const f = opts.fetchImpl ?? fetch;
  const hint = dateHint(s.eventId);
  // The local day the name gives (05 UTC to 12 UTC the next day covers every US zone), or the
  // day and a half before the placeholder.
  const from = hint
    ? Date.parse(`${hint}T05:00:00Z`) / 1000
    : s.start - 36 * 3600;
  const to = hint ? from + 31 * 3600 : s.start;
  const pts = s.path.filter(
    (p) => Number.isFinite(p[0]) && Number.isFinite(p[1]),
  );
  if (!pts.length) return null;
  const near = (lat: number, lon: number, lim: number) =>
    pts.some(([x, y]) => km(y, x, lat, lon) <= lim);
  const dur = Math.round(Math.max(120, ((s.lengthMi ?? 0) / 30) * 3600));
  const wfo = /^[A-Z]{3}$/.test(String(s.wfo ?? "")) ? `&wfos=${s.wfo}` : "";
  try {
    const r = await f(`${LSR}?sts=${iso(from)}&ets=${iso(to)}${wfo}`, {
      signal: opts.signal,
      cache: "no-store",
    });
    if (r.ok) {
      const j = (await r.json()) as {
        features?: { properties: Record<string, unknown> }[];
      };
      const hits = (j.features ?? [])
        .map(({ properties: p }) => ({
          type: String(p.type ?? ""),
          lat: Number(p.lat),
          lon: Number(p.lon),
          at: Date.parse(String(p.valid ?? "")) / 1000,
        }))
        .filter(
          (x) =>
            x.type in RANK &&
            Number.isFinite(x.at) &&
            near(x.lat, x.lon, x.type === "T" ? 15 : 8),
        );
      if (hits.length) {
        const best = Math.min(...hits.map((x) => RANK[x.type]));
        const times = hits
          .filter((x) => RANK[x.type] === best)
          .map((x) => x.at);
        // Reports are logged a few minutes after the fact.
        const start = Math.min(...times) - 180;
        return {
          start,
          end: Math.max(start + dur, Math.max(...times)),
          source: "reports",
        };
      }
    }
  } catch {
    /* fall through to the warnings */
  }
  try {
    const r = await f(`${SBW}?sts=${iso(from)}&ets=${iso(to)}${wfo}`, {
      signal: opts.signal,
      cache: "no-store",
    });
    if (!r.ok) return null;
    const j = (await r.json()) as {
      features?: {
        properties: Record<string, unknown>;
        geometry?: { type: string; coordinates: number[][][] | number[][][][] };
      }[];
    };
    const mid = pts[Math.floor(pts.length / 2)];
    const issued = (j.features ?? [])
      .filter((w) => {
        const p = w.properties;
        if (!["TO", "SV"].includes(String(p.phenomena))) return false;
        const g = w.geometry;
        if (!g) return false;
        const polys = (
          g.type === "MultiPolygon" ? g.coordinates : [g.coordinates]
        ) as number[][][][];
        return polys.some((poly) => inside(mid, poly[0]));
      })
      .map((w) => Date.parse(String(w.properties.issue ?? "")) / 1000)
      .filter(Number.isFinite);
    if (!issued.length) return null;
    const start = Math.min(...issued) + 300;
    return { start, end: start + dur, source: "warning" };
  } catch {
    return null;
  }
}
