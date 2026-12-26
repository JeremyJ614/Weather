import { getViewer } from "@/lib/auth/viewer";
import type { ChaseDay } from "@/lib/chase/engine";
import { supabaseAdmin } from "@/lib/supabase/admin";

/**
 * GET ?day=YYYY-MM-DD → that day's outlook with every look the scanner took. Admins only (owner,
 * 2026-12-26): the public outlook is sent without it (`chase` in lib/pages/live.ts).
 */
export async function GET(request: Request) {
  const viewer = await getViewer();
  if (!viewer.isAdmin) return new Response("Not found", { status: 404 });
  const day = new URL(request.url).searchParams.get("day") ?? "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day))
    return Response.json({ error: "Bad day" }, { status: 400 });
  const { data } = await supabaseAdmin()
    .from("chase_days")
    .select("data")
    .eq("day", day)
    .maybeSingle();
  return Response.json((data?.data as ChaseDay | undefined) ?? null, {
    headers: { "Cache-Control": "private, no-store" },
  });
}
