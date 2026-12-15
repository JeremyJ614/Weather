import "server-only";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { buildWall, type DonorRow, type MemberRow, type Wall } from "./wall";

/** The wall from the database: opted-in names, initials for the rest, nothing identifying. */
export async function liveWall(): Promise<Wall | null> {
  const db = supabaseAdmin();
  const since = new Date(Date.now() - 90 * 86_400_000).toISOString();
  const [p, s, d] = await Promise.all([
    db
      .from("profiles")
      .select(
        "id, first_name, last_name, nickname, use_nickname, show_on_wall, created_at",
      )
      .order("created_at", { ascending: false })
      .limit(5000),
    db.from("subscriptions").select("user_id, tier, status, comped"),
    db
      .from("donations")
      .select("name, created_at")
      .eq("on_wall", true)
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .limit(200),
  ]);
  if (p.error) return null;
  const plan = new Map(
    (s.data ?? [])
      .filter((x) => x.status === "active" || x.comped)
      .map((x) => [x.user_id as string, x.tier as string]),
  );
  const members: MemberRow[] = (p.data ?? []).map((r) => ({
    first: r.first_name ?? "",
    last: r.last_name ?? "",
    nickname: r.nickname,
    useNickname: !!r.use_nickname,
    show: !!r.show_on_wall,
    plan: plan.get(r.id as string) ?? "free",
    at: r.created_at as string,
  }));
  const donors: DonorRow[] = (d.data ?? []).map((r) => ({
    name: String(r.name ?? ""),
    at: r.created_at as string,
  }));
  return buildWall(members, donors);
}
