import { EF_ORDER, surveyedTracks } from "@/lib/history/data";
import { readQuery } from "@/lib/history/embed";
import { LIMITS, limited } from "@/lib/ratelimit";
import { SITE } from "@/lib/seo/site";

export const maxDuration = 60;

const DOCS = `${SITE.url}/open-data`;
const ATTRIBUTION =
  "Tornado tracks from NWS Damage Assessment Toolkit surveys, compiled by StormSync Weather (weather.sswx.space).";
const COLUMNS = [
  "date",
  "state",
  "rating",
  "miles",
  "width_yards",
  "deaths",
  "injuries",
  "office",
  "start_lat",
  "start_lon",
  "end_lat",
  "end_lon",
  "source",
] as const;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
};

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}

const cell = (v: string | number) => {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const r4 = (n: number | undefined) =>
  n === undefined ? "" : Math.round(n * 1e4) / 1e4;

/**
 * Open tornado data for teachers, students and journalists (Document 4 A11):
 * GET /api/public/tornadoes?year=2025&state=OK&min=EF2&format=csv|json
 * Every surveyed tornado track of a year with its rating, length, width, casualties, office
 * and start and end points. Free, no key, CORS open; a finished year is cached for a week.
 * Each file carries the attribution and a link back to the docs page.
 */
export async function GET(req: Request) {
  const slow = limited(req, "public/tornadoes", LIMITS.heavy);
  if (slow) return slow;
  const q = new URL(req.url).searchParams;
  const { year, state } = readQuery(q);
  const min = EF_ORDER.includes((q.get("min") ?? "").toUpperCase())
    ? (q.get("min") ?? "").toUpperCase()
    : "";
  const csv = q.get("format") === "csv";
  const done = year < new Date().getUTCFullYear();
  const ttl = done ? 7 * 86400 : 3600;
  let all;
  try {
    all = await surveyedTracks(`${year}-01-01`, `${year + 1}-01-01`, ttl);
  } catch {
    return Response.json(
      { error: "The NWS damage survey service isn't answering right now." },
      { status: 502, headers: CORS },
    );
  }
  const floor = min ? EF_ORDER.indexOf(min) : -1;
  const rows = all
    .filter(
      (s) =>
        (!state || s.track.st === state) &&
        EF_ORDER.indexOf(s.track.ef) >= floor,
    )
    .map(({ track: t, pts }) => ({
      date: t.date,
      state: t.st,
      rating: t.ef,
      miles: t.miles,
      width_yards: t.yards,
      deaths: t.deaths,
      injuries: t.hurt,
      office: t.wfo,
      start_lat: r4(pts[0]?.[1]),
      start_lon: r4(pts[0]?.[0]),
      end_lat: r4(pts.at(-1)?.[1]),
      end_lon: r4(pts.at(-1)?.[0]),
    }));
  const name = `stormsync-tornadoes-${year}${state ? `-${state}` : ""}${min ? `-${min}plus` : ""}`;
  const headers = {
    ...CORS,
    "Cache-Control": `public, s-maxage=${ttl}, stale-while-revalidate=${ttl}`,
    Link: `<${DOCS}>; rel="describedby", <${SITE.url}/severe-weather-history>; rel="related"`,
    "X-Attribution": ATTRIBUTION,
  };
  if (csv) {
    const lines = [
      COLUMNS.join(","),
      ...rows.map((r) =>
        [...Object.values(r).map((v) => cell(v)), "weather.sswx.space"].join(
          ",",
        ),
      ),
    ];
    return new Response(`${lines.join("\n")}\n`, {
      headers: {
        ...headers,
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `inline; filename="${name}.csv"`,
      },
    });
  }
  return Response.json(
    {
      source: {
        name: "StormSync Weather",
        url: SITE.url,
        docs: DOCS,
        attribution: ATTRIBUTION,
        license:
          "Free to use with credit and a link to weather.sswx.space. The underlying NWS data is public domain.",
      },
      query: { year, state: state || null, min: min || null },
      complete: done,
      count: rows.length,
      columns: COLUMNS.slice(0, -1),
      tornadoes: rows,
    },
    { headers },
  );
}
