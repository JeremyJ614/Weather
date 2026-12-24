import { classify } from "@/lib/warnings/reports";
import { noaaMap, type NoaaMap } from "./noaa";
import type { Product } from "./products";
import { siteMap, type SiteMap } from "./site";

/**
 * The time machine's days, reports, warnings and links (upgrade 7.3). A storm day runs noon to
 * noon UTC, as the National Weather Service counts them, so an evening's storms stay together.
 */
export const MIN = 60_000;
export const HOUR = 3_600_000;
export const DAY = 86_400_000;
/** The national mosaic, the storm reports and the warnings all go back this far. */
export const FIRST = Date.UTC(2011, 0, 1, 12);
/** NOAA's own MRMS files start here. */
export const NOAA_FIRST = Date.UTC(2020, 9, 14, 12);

/** When the storm day around a moment began. */
export const dayOf = (t: number) =>
  Math.floor((t - 12 * HOUR) / DAY) * DAY + 12 * HOUR;
/** "2011-04-27", the storm day's own date. */
export const keyOf = (day: number) =>
  new Date(day - 12 * HOUR).toISOString().slice(0, 10);
export const fromKey = (key: string) => Date.parse(`${key}T12:00:00Z`);
export const inside = (t: number, now: number) =>
  Math.max(FIRST, Math.min(now - 5 * MIN, t));

/** What replays when a map of the picker is chosen, and why when it isn't that map itself. */
export type PastMap = {
  kind: "mosaic" | "noaa" | "site";
  noaa: NoaaMap | null;
  site: SiteMap | null;
  note: string;
};
const like = (id: string, over: Partial<NoaaMap>): NoaaMap => ({
  ...noaaMap(id)!,
  every: 10,
  ...over,
});
/** The maps that come ready-made on the live page, drawn from NOAA's own files instead. */
const OWN: Record<string, () => NoaaMap> = {
  nexrcomp: () =>
    like("echo-low", {
      id: "nexrcomp",
      label: "MRMS Composite",
      dir: "MergedReflectivityQCComposite_00.50",
      desc: "The strongest echo anywhere above each spot, every radar merged.",
    }),
  nexrdhr: () =>
    like("echo-low", {
      id: "nexrdhr",
      label: "Hybrid-Scan",
      dir: "ReflectivityAtLowestAltitude_00.50",
      desc: "The lowest usable beam everywhere, every radar merged.",
    }),
  mrmsrot: () =>
    like("tracks-24", {
      id: "mrmsrot",
      label: "Rotation Tracks",
      dir: "RotationTrack60min_00.50",
      desc: "Where storms spun near the ground over the hour before.",
    }),
  mrmsmesh: () =>
    like("hail-24", {
      id: "mrmsmesh",
      label: "Hail Size (MESH)",
      dir: "MESH_00.50",
      desc: "The largest hail the radars estimated in each storm at this moment.",
    }),
  mrmsrate: () =>
    like("vil", {
      id: "mrmsrate",
      label: "Rain Rate",
      dir: "PrecipRate_00.00",
      desc: "How hard it was raining at this moment, in inches an hour.",
      unit: "in/hr",
      digits: 1,
      times: 1 / 25.4,
      levels: [0.05, 0.2, 0.5, 1, 1.75, 2.75, 4, 6],
      ticks: [0.05, 0.2, 0.5, 1, 1.75, 2.75, 4, 6],
      lead: "Hardest rain",
      says: (v) =>
        v < 0.2
          ? "Light"
          : v < 0.5
            ? "Moderate"
            : v < 2
              ? "Heavy"
              : "Torrential",
    }),
  nexr1hpcp: () =>
    like("rain-24", {
      id: "nexr1hpcp",
      label: "1-Hour Rain",
      dir: "RadarOnly_QPE_01H_00.00",
      desc: "Rain the radars measured over the hour before.",
      levels: [0.02, 0.05, 0.1, 0.2, 0.35, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2],
      ticks: [0.02, 0.1, 0.35, 0.75, 1.25, 2],
    }),
};
const OLD =
  "NOAA's own maps go back to October 14, 2020. Showing base reflectivity.";
export function pastMap(
  p: Pick<Product, "id" | "group" | "source" | "label">,
  day: number,
): PastMap {
  const base: PastMap = { kind: "mosaic", noaa: null, site: null, note: "" };
  if (p.source === "site")
    return { ...base, kind: "site", site: siteMap(p.id) };
  const noaa = p.source === "noaa" ? noaaMap(p.id) : (OWN[p.id]?.() ?? null);
  if (noaa)
    return day < NOAA_FIRST
      ? { ...base, note: OLD }
      : {
          ...base,
          kind: "noaa",
          noaa: { ...noaa, every: Math.max(10, noaa.every ?? 30) },
        };
  if (p.source === "iem" || p.source === "wms") return base;
  return {
    ...base,
    note: `${p.label} isn't kept for past days. Showing base reflectivity.`,
  };
}

/** The mosaic's moments in a storm day: one every five minutes, up to now. */
export function momentsOf(day: number, now: number, step = 5) {
  const end = Math.min(day + DAY, now - 5 * MIN);
  const out: number[] = [];
  for (let t = Math.max(day, FIRST); t <= end; t += step * MIN) out.push(t);
  return out;
}

export type Kind = "tornado" | "hail" | "wind";
export const KINDS: Kind[] = ["tornado", "hail", "wind"];
export type Rep = {
  t: number;
  kind: Kind;
  lat: number;
  lon: number;
  /** "1.75 in hail", "70 mph", or nothing. */
  size: string;
  city: string;
  st: string;
  says: string;
};
type Feature = {
  properties: Record<string, unknown>;
  geometry?: { type: string; coordinates: unknown } | null;
};
const text = (v: unknown) =>
  v === null || v === undefined || v === "None" ? "" : String(v).trim();
/** "2 NNE FORT OGLETHORPE" as people write it. */
export const placeCase = (s: string) =>
  s
    .toLowerCase()
    .replace(/(^|[\s(/-])([a-z])/g, (_, a: string, b: string) => {
      return a + b.toUpperCase();
    })
    .replace(/^([\d.]+\s+)([A-Za-z]{1,3})\s/, (_, a: string, b: string) => {
      return `${a}${b.toUpperCase()} `;
    });

/** A day's tornado, hail and wind reports, oldest first (IEM's archive of NWS reports). */
export function readReports(
  feed: { features?: Feature[] },
  day: number,
): Rep[] {
  const out: Rep[] = [];
  for (const { properties: p } of feed.features ?? []) {
    const kind = classify(text(p.typetext));
    if (kind !== "tornado" && kind !== "hail" && kind !== "wind") continue;
    // Gradient wind (no storm) isn't what a storm replay is about.
    if (kind === "wind" && !/^(MARINE )?T/i.test(text(p.typetext))) continue;
    const t = Date.parse(text(p.valid));
    const [lat, lon] = [Number(p.lat), Number(p.lon)];
    if (!(t >= day && t < day + DAY) || !lat || !lon) continue;
    const mag = Number(p.magf);
    out.push({
      t,
      kind,
      lat,
      lon,
      size: !(mag > 0)
        ? ""
        : kind === "hail"
          ? `${mag} in hail`
          : kind === "wind"
            ? `${Math.round(mag)} mph`
            : "",
      city: placeCase(text(p.city)),
      st: text(p.st) || text(p.state),
      says: text(p.remark),
    });
  }
  return out.sort((a, b) => a.t - b.t);
}

export type Box = {
  id: string;
  event: string;
  from: number;
  to: number;
  rings: [number, number][][];
  /** 0 a warning, 1 a particularly dangerous situation, 2 an emergency. */
  rank: 0 | 1 | 2;
};
const EVENTS: Record<string, string> = {
  TO: "Tornado Warning",
  SV: "Severe Thunderstorm Warning",
  FF: "Flash Flood Warning",
};
const yes = (v: unknown) => v === true || text(v) === "True";
/** A day's tornado, severe and flash flood warnings, each shape with the minutes it stood. */
export function readWarnings(
  feed: { features?: Feature[] },
  day: number,
): Box[] {
  const out: Box[] = [];
  for (const { properties: p, geometry: g } of feed.features ?? []) {
    const event = EVENTS[text(p.phenomena)];
    if (!event || text(p.significance) !== "W" || !g) continue;
    const from = Date.parse(text(p.polygon_begin));
    const to = Date.parse(text(p.polygon_end));
    // The archive also hands over shapes from other months.
    if (!(to > from) || to <= day || from >= day + DAY) continue;
    const polys = (g.type === "Polygon" ? [g.coordinates] : g.coordinates) as [
      number,
      number,
    ][][][];
    out.push({
      id: `${text(p.wfo)}-${text(p.phenomena)}-${text(p.eventid)}-${from}`,
      event,
      from,
      to,
      rings: polys.flat(),
      rank: yes(p.is_emergency) ? 2 : yes(p.is_pds) ? 1 : 0,
    });
  }
  return out.sort((a, b) => a.from - b.from);
}

/** Reports in each ten minutes of the day, by kind. */
export const TEN = 144;
export function binsOf(reports: Rep[], day: number) {
  const out = {
    tornado: new Uint16Array(TEN),
    hail: new Uint16Array(TEN),
    wind: new Uint16Array(TEN),
  };
  for (const r of reports) {
    const i = Math.floor((r.t - day) / (10 * MIN));
    if (i >= 0 && i < TEN) out[r.kind][i]++;
  }
  return out;
}

/** The day's busiest half hour, tornadoes first, and the middle of it on the map. */
export function peakOf(reports: Rep[]) {
  const tor = reports.filter((r) => r.kind === "tornado");
  const list = tor.length >= 3 ? tor : reports;
  if (!list.length) return null;
  let best: Rep[] = [];
  for (let i = 0, j = 0; i < list.length; i++) {
    while (j < list.length && list[j].t <= list[i].t + 30 * MIN) j++;
    if (j - i > best.length) best = list.slice(i, j);
  }
  const mid = (v: number[]) => v.sort((a, b) => a - b)[v.length >> 1];
  return {
    t: Math.round(mid(best.map((r) => r.t)) / (5 * MIN)) * 5 * MIN,
    lat: mid(best.map((r) => r.lat)),
    lon: mid(best.map((r) => r.lon)),
    n: best.length,
  };
}

/** A moment, a map and a view in the address: the page opens right there. */
export type When = {
  t: number;
  map: string;
  at: [lat: number, lon: number, zoom: number] | null;
};
export function pastLink(w: When) {
  const q = [
    `when=${new Date(w.t).toISOString().slice(0, 16)}Z`,
    `map=${encodeURIComponent(w.map)}`,
  ];
  if (w.at)
    q.push(
      `at=${w.at[0].toFixed(2)},${w.at[1].toFixed(2)},${w.at[2].toFixed(1)}`,
    );
  return `/radar-model-runs?${q.join("&")}`;
}
export function readLink(search: string, now: number): When | null {
  const q = new URLSearchParams(search);
  const t = Date.parse(q.get("when") ?? "");
  if (!t || t < FIRST || t > now) return null;
  const at = (q.get("at") ?? "").split(",").map(Number);
  const ok =
    at.length === 3 &&
    at.every(Number.isFinite) &&
    Math.abs(at[0]) <= 72 &&
    Math.abs(at[1]) <= 180 &&
    at[2] >= 2 &&
    at[2] <= 14;
  return {
    t: inside(t, now),
    map: q.get("map") ?? "n0q",
    at: ok ? [at[0], at[1], at[2]] : null,
  };
}
