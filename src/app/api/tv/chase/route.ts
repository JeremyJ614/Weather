import { supabaseAdmin } from "@/lib/supabase/admin";
import { chaseDay, type ChaseDay, type Target } from "@/lib/chase/engine";
import { PARAM_GROUPS, fillFor, valueOf } from "@/lib/chase/params";
import { chaseDayList, latestFinished, verifyDay } from "@/lib/chase/verifyRun";
import { LIMITS, limited } from "@/lib/ratelimit";

export const maxDuration = 60;

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** The ingredients the chase map names, at a target's peak hour. */
const MIX = ["cape", "shear", "srh", "lcl"];
const mixOf = (t: Target) =>
  t.hour
    ? PARAM_GROUPS.flatMap((g) => g.rows)
        .filter((r) => MIX.includes(r.id))
        .flatMap((r) => {
          const v = valueOf(r, t.hour);
          if (v == null) return [];
          return [
            {
              id: r.id,
              v: Math.round(v),
              unit: r.unit,
              k: Math.round(fillFor(r, v) * 100) / 100,
              word: r.read(v),
            },
          ];
        })
    : [];

/**
 * GET /api/tv/chase → today's Storm Chasing Outlook for the TV (open to guests, so it plays
 * after plan locks): the two targets with their storm mode and bust odds, and the day's score.
 *
 * GET ?day=YYYY-MM-DD (or `auto`, the latest finished day) → that day's outlook beside what
 * really happened: the "How close was it?" video (N1). One saved row (or one archived year file,
 * read in memory), plus the public report, warning and survey feeds. A day whose reports have
 * settled never changes, so it is held at the edge for a year; one still settling for minutes.
 * GET ?days=1 → only the list of days that have an outlook (the Social Corner's day picker).
 */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  if (q.get("days") === "1") {
    try {
      return Response.json(await chaseDayList(), {
        headers: {
          "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=7200",
        },
      });
    } catch {
      return Response.json(
        { error: "The outlook's days aren't answering." },
        { status: 502 },
      );
    }
  }
  const asked = q.get("day");
  if (asked) {
    const slow = limited(req, "tv/chase-day", LIMITS.heavy);
    if (slow) return slow;
    const today = chaseDay();
    if (asked !== "auto" && (!DAY.test(asked) || asked > today))
      return Response.json({ error: "Pick a past day." }, { status: 400 });
    try {
      const day = asked === "auto" ? await latestFinished() : asked;
      const v = day ? await verifyDay(day) : null;
      if (!v)
        return Response.json(
          { error: "The outlook has no record of that day." },
          {
            status: 404,
            headers: { "Cache-Control": "public, s-maxage=600" },
          },
        );
      const forever = asked !== "auto" && v.final && v.missing.length === 0;
      return Response.json(v, {
        headers: {
          "Cache-Control": forever
            ? "public, s-maxage=31536000, immutable"
            : v.missing.length
              ? // A feed that failed is asked again soon, not served stale for ten minutes.
                "public, s-maxage=60"
              : "public, s-maxage=600, stale-while-revalidate=1800",
        },
      });
    } catch {
      return Response.json(
        { error: "That day couldn't be loaded right now." },
        { status: 502 },
      );
    }
  }
  try {
    const { data } = await supabaseAdmin()
      .from("chase_days")
      .select("data")
      .eq("day", chaseDay())
      .maybeSingle();
    const day = (data?.data ?? null) as ChaseDay | null;
    return Response.json(
      day
        ? {
            day: day.day,
            quiet: day.quiet,
            spcTop: day.spcTop,
            targets: day.targets.slice(0, 2).map((t) => ({
              place: t.place,
              lat: t.lat,
              lon: t.lon,
              score: t.score,
              peak: t.peak,
              /** The chance storms form near it in that hour. */
              ci: t.hour?.ci ?? null,
              mix: mixOf(t),
              motion:
                t.hour?.motionMph != null && t.hour.motionTo != null
                  ? { mph: t.hour.motionMph, to: t.hour.motionTo }
                  : null,
              mode: t.mode,
              bust: t.bust,
              spc: t.spc,
              why: t.why.slice(0, 2),
            })),
          }
        : { day: null, quiet: true, spcTop: 0, targets: [] },
      {
        headers: {
          "Cache-Control": "public, s-maxage=900, stale-while-revalidate=21600",
        },
      },
    );
  } catch {
    return Response.json(
      { error: "The chase outlook isn't ready yet." },
      { status: 502 },
    );
  }
}
