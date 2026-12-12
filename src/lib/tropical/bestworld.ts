import { coord } from "./atcf";
import { validFix } from "./geo";
import { JTWC, type WorldBasin, type WorldStorm } from "./jtwc";
import { mph, windMph } from "./style";

/**
 * The backup for the worldwide storm list (A2, 2026-12-08): JTWC's own best-track files,
 * mirrored openly by NCAR's Research Applications Laboratory. Every storm JTWC numbers has
 * one (`bwp312026.dat`), updated each six hours while it lives, so a storm is "active" when
 * its newest fix is recent. Used when JTWC's warning feed does not answer, and to add any
 * hurricane-strength storm the feed leaves out. Only the parsing is here; the fetching and
 * the merge are in world.ts.
 */
export const RAL =
  "https://hurricanes.ral.ucar.edu/repository/data/bdecks_open";

/** How many of a basin's newest numbered storms to look at: enough to cover every one alive. */
export const LOOK_AT: Record<WorldBasin, number> = { wp: 3, io: 2, sh: 3 };

/** The files (by year) that may hold a live storm now. Southern seasons run July to June and are named for the year they end. */
export function seasonYears(now: Date): Record<WorldBasin, number[]> {
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth() + 1;
  return {
    wp: m === 1 ? [y, y - 1] : [y],
    io: m === 1 ? [y, y - 1] : [y],
    sh: m >= 7 ? (m === 7 ? [y + 1, y] : [y + 1]) : [y],
  };
}

/** Numbered storms (not the 90-99 invests) in one basin and year's directory listing, newest first. */
export function listDecks(
  html: string,
  basin: WorldBasin,
  year: number,
): number[] {
  const out = new Set<number>();
  const re = new RegExp(`href="b${basin}(\\d{2})${year}\\.dat"`, "g");
  for (const m of html.matchAll(re))
    if (Number(m[1]) < 90) out.add(Number(m[1]));
  return [...out].sort((a, b) => b - a);
}

export type BestFix = {
  dtg: string;
  lat: number;
  lon: number;
  kt: number;
  mb: number | null;
  dir: number | null;
  speedKt: number | null;
  name: string;
  sub: string;
};

/** A best-track file as one fix per time, oldest first; unreal positions are dropped. */
export function parseBdeck(text: string): BestFix[] {
  const by = new Map<string, BestFix>();
  for (const line of text.split("\n")) {
    const c = line.split(",").map((x) => x.trim());
    if (c.length < 10 || c[4] !== "BEST" || !/^\d{10}$/.test(c[2])) continue;
    const lat = coord(c[6]);
    const lon = coord(c[7]);
    const kt = Number(c[8]);
    if (lat == null || lon == null || !validFix(lat, lon)) continue;
    if (!Number.isFinite(kt)) continue;
    const mb = Number(c[9]);
    const dir = Number(c[25]);
    const speed = Number(c[26]);
    by.set(c[2], {
      dtg: c[2],
      lat,
      lon,
      kt,
      mb: mb > 800 && mb < 1100 ? mb : null,
      dir: c[25] !== "" && dir >= 0 && dir <= 360 ? dir : null,
      speedKt: c[26] !== "" && Number.isFinite(speed) ? speed : null,
      name: c[27] ?? "",
      sub: c[22] ?? "",
    });
  }
  return [...by.values()].sort((a, b) => a.dtg.localeCompare(b.dtg));
}

const dtgMs = (d: string) =>
  Date.UTC(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6, 8), +d.slice(8, 10));
const dtgIso = (d: string) =>
  `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}T${d.slice(8, 10)}:00:00Z`;

/** Is the newest fix recent enough that the storm is still alive? Six-hourly fixes, with slack. */
export function isActive(fixes: BestFix[], now: number, maxAgeH = 12): boolean {
  const last = fixes[fixes.length - 1];
  if (!last) return false;
  const ageH = (now - dtgMs(last.dtg)) / 3600_000;
  return ageH <= maxAgeH && ageH >= -6;
}

/** "Super Typhoon", "Tropical Cyclone" and so on, by basin and 1-minute wind in knots. */
export function kindOf(basin: WorldBasin, kt: number): string {
  if (basin === "wp" && kt >= 130) return "Super Typhoon";
  if (kt >= 64) return basin === "wp" ? "Typhoon" : "Tropical Cyclone";
  if (kt >= 34) return "Tropical Storm";
  return "Tropical Depression";
}

const title = (s: string) =>
  s
    .toLowerCase()
    .replace(/\b[a-z]/g, (c) => c.toUpperCase())
    .trim();

/** One live storm from its best track, shaped like a JTWC warning (with no forecast track). */
export function toWorldStorm(
  basin: WorldBasin,
  year: number,
  num: number,
  fixes: BestFix[],
): WorldStorm {
  const last = fixes[fixes.length - 1];
  const nn = String(num).padStart(2, "0");
  const code = `${basin}${nn}${String(year % 100).padStart(2, "0")}`;
  const named = last.name && !/^(NONAME|INVEST|UNNAMED)$/i.test(last.name);
  const name = named ? title(last.name) : `${nn}${last.sub || ""}`.trim();
  return {
    code,
    basin,
    num: `${nn}${last.sub || ""}`,
    name,
    title: `${kindOf(basin, last.kt)} ${name}`,
    kt: last.kt,
    mph: windMph(last.kt),
    gustKt: null,
    pressure: last.mb,
    lat: last.lat,
    lon: last.lon,
    dir: last.dir,
    speedMph: last.speedKt != null ? mph(last.speedKt) : null,
    warning: null,
    valid: dtgIso(last.dtg),
    forecast: [{ tau: 0, lat: last.lat, lon: last.lon, kt: last.kt }],
    past: fixes
      .slice(-41, -1)
      .map((p) => ({ lat: p.lat, lon: p.lon, kt: p.kt })),
    remarks: "",
    text: "The Joint Typhoon Warning Center's warning isn't available right now, so this is its latest best-track position and wind (updated every six hours), with no forecast track.",
    links: {
      text: `${JTWC}/jtwc.html`,
      graphic: "",
      prog: "",
    },
    source: "best-track",
  };
}

/**
 * Warnings first; best tracks fill in. With the warnings answering, only a storm at hurricane
 * or typhoon strength (64 kt) that they lack is added (weaker ones may be left out); with them
 * down, every best-track storm at tropical-storm strength (34 kt) or more stands in.
 */
export function mergeWorld(
  warned: WorldStorm[] | null,
  best: WorldStorm[] | null,
): { storms: WorldStorm[]; source: "live" | "backup" } | null {
  if (warned) {
    const have = new Set(warned.map((w) => w.code));
    const extra = (best ?? []).filter((b) => !have.has(b.code) && b.kt >= 64);
    return { storms: [...warned, ...extra], source: "live" };
  }
  if (best) return { storms: best.filter((b) => b.kt >= 34), source: "backup" };
  return null;
}
