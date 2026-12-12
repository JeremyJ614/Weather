import { labelPct, levelIndex } from "@/lib/colors/spc";

/**
 * Forecast vs Reality (Social Corner video, Z2 23): the Storm Prediction Center's outlook for a
 * convective day (12Z to 12Z) set against the severe storm reports that actually came in. Pure
 * helpers: the route fetches the files, these read them, place every report in the outlook and
 * judge how the day went.
 */
export type Kind = "tornado" | "wind" | "hail";
export const KINDS: Kind[] = ["tornado", "wind", "hail"];

export type SevereReport = {
  k: Kind;
  /** When it happened, ms. */
  t: number;
  lat: number;
  lon: number;
  /** EF rating, wind in mph or hail in inches; null when the report gave none. */
  mag: number | null;
  place: string;
  st: string;
};

const HOUR = 3_600_000;

/**
 * SPC's report list for a convective day: three tables (tornado, wind, hail) one after another,
 * each with its own header. Times are UTC "HHMM"; a convective day starts at 12Z, so times before
 * 12Z belong to the next calendar day.
 */
export function parseReports(csv: string, day: string): SevereReport[] {
  const [y, m, d] = day.split("-").map(Number);
  const base = Date.UTC(y, m - 1, d);
  const out: SevereReport[] = [];
  let kind: Kind | null = null;
  for (const raw of csv.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith("Time,")) {
      kind = line.startsWith("Time,F_Scale")
        ? "tornado"
        : line.startsWith("Time,Speed")
          ? "wind"
          : line.startsWith("Time,Size")
            ? "hail"
            : null;
      continue;
    }
    if (!kind) continue;
    // The comment is free text and may hold commas, so only the first seven columns are split.
    const p = line.split(",");
    if (p.length < 7 || !/^\d{4}$/.test(p[0])) continue;
    const hh = Number(p[0].slice(0, 2));
    const mm = Number(p[0].slice(2));
    const lat = Number(p[5]);
    const lon = Number(p[6]);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || hh > 23 || mm > 59)
      continue;
    if (Math.abs(lat) > 90 || Math.abs(lon) > 180) continue;
    const t = base + hh * HOUR + mm * 60_000 + (hh < 12 ? 24 * HOUR : 0);
    const val = Number(p[1]);
    let mag: number | null = null;
    if (kind === "hail") mag = val > 0 ? val / 100 : null;
    else if (kind === "wind") mag = val > 0 ? val : null;
    else {
      const ef = /EF[- ]?(\d)/i.exec(`${p[1]} ${p.slice(7).join(",")}`);
      mag = ef ? Number(ef[1]) : null;
    }
    out.push({
      k: kind,
      t,
      lat,
      lon,
      mag,
      place: p[2].trim(),
      st: p[4].trim(),
    });
  }
  return out.sort((a, b) => a.t - b.t);
}

/** How busy a day was, for picking the one worth a video: a tornado counts as ten other reports. */
export const dayWeight = (rs: Pick<SevereReport, "k">[]) =>
  rs.reduce((a, r) => a + (r.k === "tornado" ? 10 : 1), 0);

/* ---------- Where a point sits in an outlook */

export type Geom = { type: string; coordinates?: unknown; geometries?: Geom[] };
export type OutlookFeat = {
  properties: { LABEL?: string };
  geometry: Geom;
};

type Ring = number[][];

function inRing(lon: number, lat: number, ring: Ring): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (
      yi > lat !== yj > lat &&
      lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi
    )
      inside = !inside;
  }
  return inside;
}

/** Inside the first ring and outside every other (a hole). */
const inPoly = (lon: number, lat: number, rings: Ring[]) =>
  rings.length > 0 &&
  inRing(lon, lat, rings[0]) &&
  !rings.slice(1).some((h) => inRing(lon, lat, h));

export function pointIn(lon: number, lat: number, g: Geom | null): boolean {
  if (!g) return false;
  if (g.type === "Polygon") return inPoly(lon, lat, g.coordinates as Ring[]);
  if (g.type === "MultiPolygon")
    return (g.coordinates as Ring[][]).some((p) => inPoly(lon, lat, p));
  if (g.type === "GeometryCollection")
    return (g.geometries ?? []).some((s) => pointIn(lon, lat, s));
  return false;
}

/** The highest category (0 general thunder to 5 high risk) over a point, or -1 for none. */
export function catAt(lon: number, lat: number, feats: OutlookFeat[]): number {
  let top = -1;
  for (const f of feats) {
    const idx = levelIndex("cat", false, String(f.properties.LABEL ?? ""));
    if (idx !== null && idx > top && pointIn(lon, lat, f.geometry)) top = idx;
  }
  return top;
}

/** The highest probability (percent) over a point in a hazard's outlook, 0 for none. */
export function pctAt(lon: number, lat: number, feats: OutlookFeat[]): number {
  let top = 0;
  for (const f of feats) {
    const pct = labelPct(String(f.properties.LABEL ?? ""));
    if (pct !== null && pct > top && pointIn(lon, lat, f.geometry)) top = pct;
  }
  return top;
}

/** The highest probability anywhere in a hazard's outlook. */
export function maxPct(feats: OutlookFeat[]): number {
  let top = 0;
  for (const f of feats) {
    const pct = labelPct(String(f.properties.LABEL ?? ""));
    if (pct !== null && pct > top && hasArea(f.geometry)) top = pct;
  }
  return top;
}

function hasArea(g: Geom | null): boolean {
  if (!g) return false;
  if (g.type === "GeometryCollection")
    return (g.geometries ?? []).some((s) => hasArea(s));
  return Array.isArray(g.coordinates) && g.coordinates.length > 0;
}

/** The highest category anywhere in the outlook (-1 when it names none). */
export function topCat(feats: OutlookFeat[]): number {
  let top = -1;
  for (const f of feats) {
    const idx = levelIndex("cat", false, String(f.properties.LABEL ?? ""));
    if (idx !== null && idx > top && hasArea(f.geometry)) top = idx;
  }
  return top;
}

/* ---------- The verdict */

export type Placed = SevereReport & {
  /** Highest category over the report: -1 outside every area, 0 general thunder only, 1 to 5 a risk area. */
  cat: number;
  /** Highest probability of the report's own hazard over it, percent. */
  pct: number;
};

export type HazardScore = {
  n: number;
  /** Reports inside any area of the hazard's own probability outlook. */
  inside: number;
  /** The highest probability the outlook gave anywhere, percent (0 when it named none). */
  max: number;
  /** Largest EF rating, wind mph or hail inches reported. */
  biggest: number | null;
};

export type Tone = "great" | "good" | "mixed" | "bad" | "quiet";
export type Verdict = {
  word: string;
  tone: Tone;
  total: number;
  /** Reports inside a risk area (level 1 or higher). */
  inside: number;
  outside: number;
  /** Share of reports inside a risk area, 0 to 1 (null with no reports). */
  caught: number | null;
  top: number;
  hazards: Record<Kind, HazardScore>;
  /** One sentence on the part that stands out. */
  note: string;
};

export function scoreSevere(
  reports: Placed[],
  top: number,
  maxes: Record<Kind, number>,
): Verdict {
  const total = reports.length;
  const inside = reports.filter((r) => r.cat >= 1).length;
  const hazards = Object.fromEntries(
    KINDS.map((k) => {
      const rs = reports.filter((r) => r.k === k);
      const mags = rs.map((r) => r.mag).filter((m): m is number => m != null);
      return [
        k,
        {
          n: rs.length,
          inside: rs.filter((r) => r.pct > 0).length,
          max: maxes[k],
          biggest: mags.length ? Math.max(...mags) : null,
        },
      ];
    }),
  ) as Record<Kind, HazardScore>;
  const caught = total ? inside / total : null;
  let word: string;
  let tone: Tone;
  if (total === 0) {
    if (top >= 2) [word, tone] = ["NOTHING HAPPENED", "bad"];
    else [word, tone] = ["QUIET, AS FORECAST", "quiet"];
  } else if (caught! >= 0.9) [word, tone] = ["NAILED IT", "great"];
  else if (caught! >= 0.75) [word, tone] = ["SOLID CALL", "good"];
  else if (caught! >= 0.5) [word, tone] = ["PARTLY CAUGHT", "mixed"];
  else if (total < 5) [word, tone] = ["A SURPRISE", "mixed"];
  else [word, tone] = ["MOSTLY MISSED", "bad"];

  const t = hazards.tornado;
  const tOut = reports.filter((r) => r.k === "tornado" && r.pct === 0).length;
  const lowest = (k: Kind) => (k === "tornado" ? "under 2%" : "under 5%");
  let note: string;
  if (total === 0)
    note =
      top >= 2
        ? "The outlook named a risk area, and no severe reports came in."
        : "No severe reports came in, as the outlook expected.";
  else if (tOut > 0)
    note = `${tOut === 1 ? "A tornado was" : `${tOut} tornadoes were`} reported where the tornado outlook said ${lowest("tornado")}.`;
  else if (t.n > 0)
    note = `Every tornado report fell inside the tornado outlook, which topped out at ${t.max}%.`;
  else if (reports.length - inside > 0)
    note = `${reports.length - inside} of ${total} reports came from outside every risk area.`;
  else note = "Every report fell inside a risk area.";
  return {
    word,
    tone,
    total,
    inside,
    outside: total - inside,
    caught,
    top,
    hazards,
    note,
  };
}

/* ---------- Which day */

/**
 * The newest convective day that has ended and been written up: its 12Z to 12Z span closed more
 * than an hour ago. Returned as "YYYY-MM-DD" (the day it began), with `count` days going back.
 */
export function completeDays(nowMs: number, count: number): string[] {
  const newest = new Date(nowMs - 37 * HOUR);
  const base = Date.UTC(
    newest.getUTCFullYear(),
    newest.getUTCMonth(),
    newest.getUTCDate(),
  );
  return Array.from({ length: count }, (_, i) =>
    new Date(base - i * 24 * HOUR).toISOString().slice(0, 10),
  );
}
