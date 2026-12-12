import { seasonData } from "@/lib/history/season-data";
import { LIMITS, limited } from "@/lib/ratelimit";

export const maxDuration = 60;

/**
 * GET /api/history/season?year=2025 → every tornado of the year the way SPC counts them, as
 * ready-to-draw tracks (the Social Corner's season videos). A finished year comes from SPC's
 * database and is cached for a week; the year in progress adds SPC's preliminary reports to the
 * damage survey and is cached for an hour. `source` says which ("spc" or "prelim").
 * `&from=04-03&to=04-04` (month and day, a finished year back to 1950, at most 8 days) returns
 * just those days, for the Super Outbreak videos.
 */
const MD = /^(\d{2})-(\d{2})$/;
function window(year: number, q: URLSearchParams) {
  const from = q.get("from");
  const to = q.get("to");
  if (from === null && to === null) return undefined;
  if (!from || !to || !MD.test(from) || !MD.test(to)) return null;
  const a = Date.parse(`${year}-${from}T00:00:00Z`);
  const b = Date.parse(`${year}-${to}T00:00:00Z`);
  // A date that does not exist (02-31) rolls over, so it is checked by reading it back.
  const ok = (t: number, md: string) =>
    Number.isFinite(t) && new Date(t).toISOString().slice(5, 10) === md;
  if (!ok(a, from) || !ok(b, to) || b < a || b - a > 7 * 86_400_000)
    return null;
  return { from: `${year}-${from}`, to: `${year}-${to}` };
}

export async function GET(req: Request) {
  const slow = limited(req, "history/season", LIMITS.heavy);
  if (slow) return slow;
  const q = new URL(req.url).searchParams;
  const year = Number(q.get("year"));
  const thisYear = new Date().getUTCFullYear();
  const win = Number.isInteger(year) ? window(year, q) : undefined;
  if (
    !Number.isInteger(year) ||
    win === null ||
    (win
      ? year < 1950 || year >= thisYear
      : year < thisYear - 15 || year > thisYear)
  )
    return Response.json({ error: "Pick a year." }, { status: 400 });
  try {
    const data = await seasonData(year, new Date(), win);
    const ttl = data.source === "spc" ? 7 * 86400 : 3600;
    return Response.json(data, {
      headers: {
        "Cache-Control": `public, s-maxage=${ttl}, stale-while-revalidate=${ttl}`,
      },
    });
  } catch {
    return Response.json(
      { error: "SPC's tornado records aren't answering right now." },
      { status: 502 },
    );
  }
}
