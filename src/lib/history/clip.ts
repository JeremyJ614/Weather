import type { OtdData, OtdFeature } from "./onthisday";
import type { OtdStory } from "./story";

/**
 * What the On This Day Storm video (Jay's Social Corner, upgrade list Z2 05) needs from a stored
 * date: the featured event's tracks, reports and storm path in a small payload, the year-by-year
 * count for the timeline, and the words. Pure, so the route stays thin and the tests are plain.
 */
export type Pt = [number, number];
export type OtdClip = {
  md: string;
  /** "December 12". */
  date: string;
  /** The records run from 1950 through this year. */
  through: number;
  kind: OtdFeature["kind"];
  year: number;
  /** The event's name, written for the page, else NOAA's plain label. */
  title: string;
  /** One line about it. */
  line: string;
  /** NOAA's facts, at most four. */
  stats: { k: string; v: string }[];
  /** What the timeline counts, and each year's count; null bars is a plain ruler. */
  series: { label: string; bars: { year: number; n: number }[] | null };
  /** Tracks from the west edge to the east, so the outbreak sweeps across. */
  tracks: { a: Pt; b: Pt | null; mag: number }[];
  reports: { k: "torn" | "wind" | "hail"; p: Pt }[];
  storm: { name: string; pts: [number, number, number][]; land: Pt } | null;
};

const MONTHS =
  "January February March April May June July August September October November December".split(
    " ",
  );
export const dateName = (md: string) =>
  `${MONTHS[Number(md.slice(0, 2)) - 1] ?? ""} ${Number(md.slice(3, 5))}`;

/** No dashes between words in anything a person reads (owner rule): commas instead. */
export const plain = (s: string) =>
  s.replace(/\s*[—–]\s*/g, ", ").replace(/\s+-\s+/g, ", ");

const r2 = (v: number) => Math.round(v * 100) / 100;
const pt = (p: Pt): Pt => [r2(p[0]), r2(p[1])];

export const MAX_TRACKS = 260;
export const MAX_REPORTS = 300;

/** The strongest `n` of a list, by `score`, kept in their first order. */
function strongest<T>(list: T[], n: number, score: (t: T) => number): T[] {
  if (list.length <= n) return list;
  const keep = new Set(
    list
      .map((t, i) => ({ i, s: score(t) }))
      .sort((a, b) => b.s - a.s || a.i - b.i)
      .slice(0, n)
      .map((e) => e.i),
  );
  return list.filter((_, i) => keep.has(i));
}

/** At most `n` of a list, taken evenly all the way through it. */
export function thin<T>(list: T[], n: number): T[] {
  if (list.length <= n) return list;
  return Array.from(
    { length: n },
    (_, i) => list[Math.floor((i * list.length) / n)],
  );
}

export function seriesOf(
  data: OtdData,
  kind: OtdFeature["kind"],
): OtdClip["series"] {
  if (kind === "hurricane") {
    const by = new Map<number, number>();
    for (const l of data.landfalls) by.set(l.year, (by.get(l.year) ?? 0) + 1);
    return {
      label: "LANDFALLS ON THIS DATE",
      bars: [...by]
        .map(([year, n]) => ({ year, n }))
        .sort((a, b) => a.year - b.year),
    };
  }
  if (kind === "tornado")
    return {
      label: "TORNADOES ON THIS DATE",
      bars: data.tornadoes.perYear.map((y) => ({ year: y.year, n: y.n })),
    };
  return { label: "NOAA RECORDS", bars: null };
}

export function clipOf(day: {
  md: string;
  data: OtdData;
  story: OtdStory | null | Record<string, unknown>;
}): OtdClip | null {
  const f = day.data.feature;
  if (!f) return null;
  const story =
    day.story && "title" in day.story ? (day.story as OtdStory) : null;
  // Only the reports that tell this event's story: on a tornado day the hail and wind dots
  // would bury the tracks (owner, 2026-11-02, on the page).
  const own = f.kind === "wind" ? "wind" : f.kind === "hail" ? "hail" : "torn";
  const reports = f.reports
    .filter((r) => r.k === "torn" || r.k === own)
    .map((r) => ({ k: r.k, p: pt(r.p) }));
  const tracks = strongest(f.tracks, MAX_TRACKS, (t) => t.mag)
    .map((t) => ({ a: pt(t.a), b: t.b ? pt(t.b) : null, mag: t.mag }))
    .sort((a, b) => a.a[0] - b.a[0]);
  return {
    md: day.md,
    date: dateName(day.md),
    through: day.data.through,
    kind: f.kind,
    year: f.year,
    title: plain(story?.title || f.label),
    line: plain(story?.headline || f.facts[0] || f.label),
    stats: f.stats.slice(0, 4).map((s) => ({ k: plain(s.k), v: plain(s.v) })),
    series: seriesOf(day.data, f.kind),
    tracks,
    reports: thin(reports, MAX_REPORTS),
    storm: f.storm
      ? {
          name: f.storm.name,
          pts: f.storm.pts.map(
            (p) =>
              [r2(p[0]), r2(p[1]), Math.round(p[2])] as [
                number,
                number,
                number,
              ],
          ),
          land: pt(f.storm.land),
        }
      : null,
  };
}
