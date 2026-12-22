import { supabaseAdmin } from "@/lib/supabase/admin";
import {
  meets,
  pathMiles,
  thin,
  trimEnds,
  type Fix,
} from "@/lib/chasereplay/core";
import {
  unpackChase,
  type StoredChase,
} from "@/features/replay/chaselog/codec";

type Payload = {
  title: string;
  tz: string;
  T0: number;
  track: Fix[];
  torn?: {
    name: string;
    ef: string;
    start: number;
    end: number;
    coords: [number, number][];
    widthYd?: number | null;
    maxwind?: number | null;
  }[];
};

/** A survey's number, when it has one (-99 and 0 stand for "unknown"). */
const known = (n?: number | null) => (n != null && n > 0 ? n : undefined);

const headers = {
  "Cache-Control": "public, s-maxage=900, stale-while-revalidate=3600",
};

async function ownerId(): Promise<string | null> {
  const { data } = await supabaseAdmin()
    .from("user_roles")
    .select("user_id")
    .eq("role", "founder")
    .limit(1)
    .maybeSingle();
  return (data?.user_id as string | undefined) ?? null;
}

/**
 * GET /api/tv/chase-replay → the Storm Chase Replay (W4-25, W15). The owner's own Chase Log only (owner's
 * note: "just pull mine for now"): `?days=1` lists the chases for the Social Corner's picker, and
 * `?day=YYYY-MM-DD` (or none, the latest) returns that chase with the first and last 5 miles of
 * the drive cut off so home never shows, the tornadoes and the moments the chaser met them.
 */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const uid = await ownerId().catch(() => null);
  if (!uid) return Response.json({ chase: null, chases: [] }, { headers });
  if (q.get("days") === "1") {
    const { data } = await supabaseAdmin()
      .from("chases")
      .select("day,title,miles,tornadoes,strongest")
      .eq("user_id", uid)
      .order("day", { ascending: false })
      .limit(30);
    return Response.json(
      {
        chases: (data ?? []).map((r) => ({
          day: r.day,
          title: r.title,
          miles: Math.round(r.miles ?? 0),
          tornadoes: r.tornadoes ?? 0,
          strongest: r.strongest || null,
        })),
      },
      { headers },
    );
  }
  const day = q.get("day") ?? "";
  let sel = supabaseAdmin()
    .from("chases")
    .select("id,title,day,tz,miles,tornadoes,strongest,payload")
    .eq("user_id", uid)
    .order("day", { ascending: false })
    .limit(1);
  if (/^\d{4}-\d{2}-\d{2}$/.test(day)) sel = sel.eq("day", day);
  const { data } = await sel.maybeSingle();
  if (!data) return Response.json({ chase: null }, { headers });
  // Stored packed (the track is an encoded string); unpack it before cutting the ends.
  const p = unpackChase(data.payload as StoredChase) as unknown as Payload;
  const track = thin(trimEnds(p.track ?? []));
  const torn = (p.torn ?? []).map((t) => ({
    name: t.name,
    ef: t.ef,
    start: t.start,
    end: t.end,
    coords: t.coords,
    widthYd: known(t.widthYd),
    maxwind: known(t.maxwind),
  }));
  return Response.json(
    {
      chase: {
        title: data.title,
        day: data.day,
        tz: data.tz || p.tz,
        T0: p.T0,
        miles: Math.round(Number(data.miles) || pathMiles(p.track ?? [])),
        tornadoes: data.tornadoes ?? torn.length,
        strongest: data.strongest,
        track,
        torn,
        meets: meets(track, torn),
      },
    },
    { headers },
  );
}
