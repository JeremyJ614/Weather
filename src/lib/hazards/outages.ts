/**
 * Power Outage Map (Fix list #43 spec §6): counties colored by customers out.
 *
 * Source (2026-12-22, bug 453): ODIN went quiet on 2026-12-08, so the numbers now come straight
 * from the utilities' own outage maps (`scripts/outages.py`, every 30 minutes, kept on this
 * repository's `outages` branch), with customers served per county, so a share out is real.
 * `adaptUtilities` puts that file in ODIN's row shape. ODIN is still read when it's fresh, for
 * the counties no utility file covers, or when the file can't be read.
 *
 * ODIN itself (2026-12-15, bug 308): the old `odin.ornl.gov/odi/map` API answers 404. ODIN now publishes
 * one row per utility per county on ORNL's open data portal (`odin-real-time-outages-county`);
 * `adaptOdin` sums those rows into one area per county in the shape the page, the API and the TV
 * scene already use. No finer (H3) data is published there, so the map is county only.
 */
export const OUT_BANDS: {
  key: string;
  min: number;
  label: string;
  def: string;
  /** Fill opacity. */
  a: number;
}[] = [
  { key: "1", min: 1, label: "1 to 99 out", def: "#7a5a14", a: 0.35 },
  { key: "100", min: 100, label: "100 to 999", def: "#d9a43a", a: 0.42 },
  { key: "1k", min: 1000, label: "1,000 to 9,999", def: "#ff7a3d", a: 0.5 },
  {
    key: "10k",
    min: 10000,
    label: "10,000 to 49,999",
    def: "#ff3b30",
    a: 0.56,
  },
  { key: "50k", min: 50000, label: "50,000 or more", def: "#ff4fa3", a: 0.62 },
];
export const bandOf = (out: number) =>
  [...OUT_BANDS].reverse().find((b) => out >= b.min) ?? OUT_BANDS[0];

/** The color key a county draws in. */
export const outageKey = (out: number) => `outage:${bandOf(out).key}`;

/** ODIN's open data only has counties now (no H3 hexagons), so the scale is honest: county only. */
export const OUT_SCALES = ["COUNTY"] as const;
export type OutScale = (typeof OUT_SCALES)[number];

export const ODIN_DATASET =
  "https://ornl.opendatasoft.com/api/explore/v2.1/catalog/datasets/odin-real-time-outages-county";
export const ODIN_EXPORT = `${ODIN_DATASET}/exports/geojson?select=county,state,name,utility_id,metersaffected,reportedstarttime,estimatedrestorationtime,cause,causekind,communitydescriptor,geom`;
/** The utilities' file (.github/workflows/outages.yml). */
export const UTILITY_FILE =
  "https://raw.githubusercontent.com/JeremyJ614/Weather/outages/outages.json";
export type UtilityFile = {
  built: string;
  utilities: {
    name: string;
    out: number;
    served: number | null;
    counties: number;
  }[];
  /** Utilities that didn't answer this time. */
  missing: string[];
  /** FIPS → [name, state], every county reported on, zero out included. */
  counties: Record<string, [string, string]>;
  /** [FIPS, utility, out, served, restoration estimate] */
  rows: [string, string, number, number | null, string | null][];
  geo: Record<string, { type: string; coordinates: unknown }>;
};

/** Older than this, the page and the screen say the feed has gone quiet. */
export const STALE_MS = 3 * 3_600_000;

/** One row of the export: one utility in one county. */
export type OdinRow = {
  type?: string;
  geometry: { type: string; coordinates: unknown } | null;
  properties: {
    county?: string | null;
    state?: string | null;
    name?: string | null;
    utility_id?: string | null;
    metersaffected?: number | null;
    /** Customers this utility serves in this county (the utilities' file only). */
    metersserved?: number | null;
    reportedstarttime?: string | null;
    estimatedrestorationtime?: string | null;
    cause?: string | null;
    causekind?: string | null;
    communitydescriptor?: string | null;
  };
};
export type OutUtility = {
  name: string;
  out: number;
  /** Customers it serves in this county; null when the source doesn't say. */
  served: number | null;
  /** Earliest reported start in this county (ISO). */
  since: string | null;
  /** The utility's own restoration estimate, latest across its rows (ISO). */
  ert: string | null;
  cause: string | null;
};
export type OutFeature = {
  type: "Feature";
  properties: {
    id: string;
    name: string;
    out: number;
    /** Customers served there by the utilities listed; 0 when any of them doesn't say. */
    served: number;
    /** JSON of OutUtility[] (MapLibre properties must be flat). */
    utilities: string;
    precision: string;
    fill: string;
    a: number;
  };
  geometry: { type: string; coordinates: unknown };
};
export type OutResult = {
  total: number;
  /** Utilities with at least one customer out. */
  reporting: number;
  /** Newest report start in the rows (ISO), a fallback for the feed's own time. */
  newest: string | null;
  features: OutFeature[];
};

/** Rounded to about 100 m, with points that collapse together dropped (the export repeats each
 * county's outline once per utility, at full precision: 3 MB becomes a few hundred kB). */
const r3 = (c: unknown): unknown => {
  if (!Array.isArray(c)) return c;
  if (typeof c[0] === "number")
    return [Math.round(c[0] * 1000) / 1000, Math.round(c[1] * 1000) / 1000];
  const out = c.map(r3);
  if (Array.isArray(out[0]) && typeof (out[0] as unknown[])[0] === "number") {
    const ring = out as number[][];
    const kept = ring.filter(
      (p, i) => i === 0 || p[0] !== ring[i - 1][0] || p[1] !== ring[i - 1][1],
    );
    return kept.length >= 4 ? kept : ring;
  }
  return out;
};

/** "NATIONAL GRID,13573" → "National Grid" (ODIN appends the EIA id and shouts). */
export function utilityName(raw: string | null | undefined): string {
  const base = (raw ?? "").replace(/,\s*\d+\s*$/, "").trim();
  if (!base) return "Utility";
  if (base !== base.toUpperCase()) return base;
  const keep = new Set(["LLC", "INC", "CO-OP", "EMC", "REA", "PUD", "TVA"]);
  return base
    .toLowerCase()
    .split(/(\s+|-|&)/)
    .map((w) =>
      keep.has(w.toUpperCase())
        ? w.toUpperCase()
        : w.replace(/^./, (x) => x.toUpperCase()),
    )
    .join("")
    .replace(/\bOf\b/g, "of")
    .replace(/\bAnd\b/g, "and");
}

/** `{"ert": "2026-12-09T02:00:00Z"}` → ISO, or null when missing or unreadable. */
export function ertOf(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    const v = (JSON.parse(raw) as { ert?: unknown }).ert;
    return typeof v === "string" && !Number.isNaN(Date.parse(v)) ? v : null;
  } catch {
    return null;
  }
}

const later = (a: string | null, b: string | null) =>
  !a ? b : !b ? a : Date.parse(b) > Date.parse(a) ? b : a;
const earlier = (a: string | null, b: string | null) =>
  !a ? b : !b ? a : Date.parse(b) < Date.parse(a) ? b : a;

/**
 * Every utility row summed into one area per county (by FIPS), colored by its band. Rows with no
 * customers out or no outline are left out (never counted as zero). The worst areas come last so
 * they draw on top.
 */
export function adaptOdin(
  rows: OdinRow[],
  fill: (key: string, def: string) => string,
): OutResult {
  type Acc = {
    id: string;
    county: string;
    state: string;
    out: number;
    geometry: { type: string; coordinates: unknown };
    utils: Map<string, OutUtility>;
  };
  const byCounty = new Map<string, Acc>();
  const utilities = new Set<string>();
  let newest: string | null = null;
  for (const r of rows) {
    const p = r.properties ?? {};
    const out = Math.max(0, Math.round(Number(p.metersaffected) || 0));
    if (!out || !r.geometry) continue;
    const id =
      p.communitydescriptor?.trim() ||
      `${p.state ?? ""}:${p.county ?? ""}`.toLowerCase();
    let a = byCounty.get(id);
    if (!a) {
      a = {
        id,
        county: p.county?.trim() ?? "",
        state: p.state?.trim() ?? "",
        out: 0,
        geometry: r.geometry,
        utils: new Map(),
      };
      byCounty.set(id, a);
    }
    a.out += out;
    const name = utilityName(p.name);
    utilities.add(p.utility_id?.trim() || name);
    const since = p.reportedstarttime ?? null;
    newest = later(newest, since);
    const u = a.utils.get(name) ?? {
      name,
      out: 0,
      served: null,
      since: null,
      ert: null,
      cause: null,
    };
    u.out += out;
    if (p.metersserved) u.served = (u.served ?? 0) + p.metersserved;
    u.since = earlier(u.since, since);
    u.ert = later(u.ert, ertOf(p.estimatedrestorationtime));
    const cause = p.cause?.trim();
    if (cause && cause.toLowerCase() !== "unknown") u.cause = cause;
    a.utils.set(name, u);
  }
  let total = 0;
  const features: OutFeature[] = [...byCounty.values()]
    .map((a) => {
      total += a.out;
      const b = bandOf(a.out);
      return {
        type: "Feature" as const,
        properties: {
          id: a.id,
          name: a.county
            ? `${/county|parish|borough|city|municipio|census area/i.test(a.county) ? a.county : `${a.county} County`}, ${a.state}`.replace(
                /, $/,
                "",
              )
            : `Part of ${a.state || "the area"}`,
          out: a.out,
          served: [...a.utils.values()].every((u) => u.served)
            ? [...a.utils.values()].reduce((t, u) => t + (u.served ?? 0), 0)
            : 0,
          utilities: JSON.stringify(
            [...a.utils.values()].sort((x, y) => y.out - x.out),
          ),
          precision: "County",
          fill: fill(`outage:${b.key}`, b.def),
          a: b.a,
        },
        geometry: {
          type: a.geometry.type,
          coordinates: r3(a.geometry.coordinates),
        },
      };
    })
    .sort((x, y) => x.properties.out - y.properties.out);
  return { total, reporting: utilities.size, newest, features };
}

/** The utilities' file as ODIN rows, so one adapter draws both. */
export const utilityRows = (f: UtilityFile): OdinRow[] =>
  f.rows
    .filter((r) => r[2] > 0)
    .map(([fips, name, out, served, ert]) => ({
      geometry: f.geo[fips] ?? null,
      properties: {
        communitydescriptor: fips,
        county: f.counties[fips]?.[0],
        state: f.counties[fips]?.[1],
        name,
        metersaffected: out,
        // A row that says more are out than it serves is a reporting quirk: no share from it.
        metersserved: served && served >= out ? served : null,
        estimatedrestorationtime: ert ? JSON.stringify({ ert }) : null,
      },
    }));

/** ODIN rows for the counties the utilities' file says nothing about (never counted twice). */
export const odinGaps = (rows: OdinRow[], f: UtilityFile) =>
  rows.filter((r) => {
    const id = r.properties?.communitydescriptor?.trim();
    return !!id && !f.counties[id];
  });
