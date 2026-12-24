import { milesBetween } from "@/lib/warnings/reports";
import type { Counts } from "./grading";

/**
 * Evidence beyond storm reports (Upgrade A14, z12 15). Reports follow people: a tornado over
 * empty ranch land can go unreported. So each graded target also looks at what the Weather
 * Service warned for, what the radars saw rotate, and what damage surveys later confirmed,
 * within 50 miles and inside the chase day. Pure: the fetching lives in `gradeRun.ts`.
 */
export type Evidence = {
  /** Tornado and severe thunderstorm warnings whose polygon came within 50 miles. */
  torWarn: number;
  svrWarn: number;
  /** Radar storm cells with a strong mesocyclone, and with a tornado vortex signature. */
  meso: number;
  tvs: number;
  /** Largest hail the radars estimated (inches), 0 when none. */
  radarHail: number;
  /** Tornadoes the NWS surveyed (damage tracks) and the strongest rating. */
  surveyed: number;
  topEf: string;
  /** Which sources answered (warnings, radar, surveys). */
  sources: string[];
};

export type Warning = {
  ph: "TO" | "SV";
  /** When it was issued, ms. */
  t?: number;
  /** Outer ring, [lon, lat]. */
  ring: [number, number][];
};
export type Cell = {
  id: string;
  radar: string;
  lat: number;
  lon: number;
  tvs: boolean;
  /** Mesocyclone strength rank (0 when none). */
  meso: number;
  /** Hail size estimate (inches). */
  hail: number;
  /** When the radar saw it, ms. */
  t?: number;
};
/** A surveyed path; its first point carries when it began, ms. */
export type Track = { lat: number; lon: number; ef: string; t?: number }[];

const R = 50;

/** Is any vertex of the ring, or its middle, within `mi` miles? (Warnings are small polygons.) */
function ringNear(
  ring: [number, number][],
  lat: number,
  lon: number,
  mi: number,
) {
  if (!ring.length) return false;
  let cx = 0;
  let cy = 0;
  for (const [x, y] of ring) {
    if (milesBetween(lat, lon, y, x) <= mi) return true;
    cx += x;
    cy += y;
  }
  return milesBetween(lat, lon, cy / ring.length, cx / ring.length) <= mi;
}

/** Strong enough to count: NEXRAD's mesocyclone strength rank 5 and up (a real circulation). */
export const MESO_MIN = 5;

/** `at` says where the target stood at a moment (null: nowhere yet), as it may have moved. */
export function evidenceAt(
  at: (ms: number) => { lat: number; lon: number } | null,
  src: {
    warnings?: Warning[] | null;
    cells?: Cell[] | null;
    tracks?: Track[] | null;
  },
): Evidence {
  const sources: string[] = [];
  let torWarn = 0;
  let svrWarn = 0;
  if (src.warnings) {
    sources.push("warnings");
    for (const w of src.warnings) {
      const s = at(w.t ?? NaN);
      if (s && ringNear(w.ring, s.lat, s.lon, R)) {
        if (w.ph === "TO") torWarn++;
        else svrWarn++;
      }
    }
  }
  const meso = new Set<string>();
  const tvs = new Set<string>();
  let radarHail = 0;
  if (src.cells) {
    sources.push("radar");
    for (const c of src.cells) {
      const s = at(c.t ?? NaN);
      if (!s || milesBetween(s.lat, s.lon, c.lat, c.lon) > R) continue;
      // A storm id is reused across radars: key it by radar too.
      const k = `${c.radar}:${c.id}`;
      if (c.tvs) tvs.add(k);
      if (c.meso >= MESO_MIN) meso.add(k);
      radarHail = Math.max(radarHail, c.hail);
    }
  }
  let surveyed = 0;
  let top = -1;
  const RANK = ["EFU", "EF0", "EF1", "EF2", "EF3", "EF4", "EF5"];
  if (src.tracks) {
    sources.push("surveys");
    for (const t of src.tracks) {
      const s = at(t[0]?.t ?? NaN);
      if (s && t.some((p) => milesBetween(s.lat, s.lon, p.lat, p.lon) <= R)) {
        surveyed++;
        top = Math.max(top, RANK.indexOf(t[0]?.ef ?? "EFU"));
      }
    }
  }
  return {
    torWarn,
    svrWarn,
    meso: meso.size,
    tvs: tvs.size,
    radarHail: Math.round(radarHail * 100) / 100,
    surveyed,
    topEf: top >= 0 ? RANK[top] : "",
    sources,
  };
}

/**
 * The 50 mile counts with the evidence folded in, for the outcome, the mode check and the bust
 * call. Surveyed tornadoes are tornadoes. A tornado warning on a storm the radar saw rotate
 * (a TVS or a strong mesocyclone) is a severe storm even with no report; so is a warned storm
 * with radar hail of an inch and a half or more. Reports already counted are never lowered.
 */
export function withEvidence(
  c: Counts,
  e: Evidence | null | undefined,
): Counts {
  if (!e) return c;
  const tor = Math.max(c.tor, e.surveyed);
  const rotating = e.tvs + e.meso;
  const warned = e.torWarn + e.svrWarn;
  const remote =
    (e.torWarn > 0 && rotating > 0 ? Math.min(e.torWarn, rotating) : 0) +
    (warned > 0 && e.radarHail >= 1.5 ? 1 : 0);
  return {
    ...c,
    tor,
    severe: c.severe + (tor - c.tor) + (c.severe ? 0 : Math.min(3, remote)),
  };
}

/** Plain words for what the evidence added, or null when it added nothing to the reports. */
export function evidenceNote(
  e: Evidence | null | undefined,
  reportTor: number,
) {
  if (!e) return null;
  const bits: string[] = [];
  if (e.surveyed > reportTor)
    bits.push(
      `${e.surveyed} surveyed tornado${e.surveyed > 1 ? "es" : ""}${e.topEf ? ` (up to ${e.topEf})` : ""}`,
    );
  if (e.torWarn)
    bits.push(`${e.torWarn} tornado warning${e.torWarn > 1 ? "s" : ""}`);
  if (e.svrWarn)
    bits.push(`${e.svrWarn} severe warning${e.svrWarn > 1 ? "s" : ""}`);
  if (e.tvs)
    bits.push(`${e.tvs} radar tornado signature${e.tvs > 1 ? "s" : ""}`);
  if (e.meso)
    bits.push(`${e.meso} rotating storm${e.meso > 1 ? "s" : ""} on radar`);
  if (e.radarHail >= 1) bits.push(`radar hail to ${e.radarHail}"`);
  return bits.length ? `Within 50 miles: ${bits.join(", ")}.` : null;
}
