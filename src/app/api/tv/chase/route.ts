import { supabaseAdmin } from "@/lib/supabase/admin";
import { chaseDay } from "@/lib/chase/engine";

/**
 * GET /api/tv/chase → today's Storm Chasing Outlook for the TV (open to guests, so it plays
 * after plan locks): the two targets with their storm mode and bust odds, and the day's score.
 */
export async function GET() {
  try {
    const { data } = await supabaseAdmin()
      .from("chase_days")
      .select("data")
      .eq("day", chaseDay())
      .maybeSingle();
    const day = (data?.data ?? null) as {
      day: string;
      quiet: boolean;
      spcTop: number;
      targets: {
        place: string;
        lat: number;
        lon: number;
        score: number;
        peak: string;
        mode: unknown;
        bust: unknown;
        spc: unknown;
        why: string[];
      }[];
    } | null;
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
