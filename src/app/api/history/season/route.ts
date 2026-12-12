import { seasonData } from "@/lib/history/season-data";
import { LIMITS, limited } from "@/lib/ratelimit";

export const maxDuration = 60;

/**
 * GET /api/history/season?year=2025 → every tornado of the year the way SPC counts them, as
 * ready-to-draw tracks (the Social Corner's season videos). A finished year comes from SPC's
 * database and is cached for a week; the year in progress adds SPC's preliminary reports to the
 * damage survey and is cached for an hour. `source` says which ("spc" or "prelim").
 */
export async function GET(req: Request) {
  const slow = limited(req, "history/season", LIMITS.heavy);
  if (slow) return slow;
  const year = Number(new URL(req.url).searchParams.get("year"));
  const thisYear = new Date().getUTCFullYear();
  if (!Number.isInteger(year) || year < thisYear - 15 || year > thisYear)
    return Response.json({ error: "Pick a year." }, { status: 400 });
  try {
    const data = await seasonData(year);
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
