import type { Metadata } from "next";
import { Suspense } from "react";
import { Page } from "@/components/admin/Dash";
import { Wait } from "@/components/ui/Wait";
import { limitsFrom } from "@/features/admin/limits/board";
import { Fills, type Space } from "@/features/admin/limits/Fills";
import { LimitCards, Runway } from "@/features/admin/limits/LimitsView";
import { requireAdmin } from "@/lib/auth/admin-guard";
import { usageReport } from "@/lib/ops/usage";

export const metadata: Metadata = {
  title: "Free limits · Admin · StormSync Media",
};

const today = () => new Date().toISOString().slice(0, 10);

/**
 * Admin → Free limits (upgrade 11.2, zzw7a:3; it was the storage watchdog): the day each free
 * limit is used up at today's pace, and what is taking the space.
 */
export default async function FreeLimits() {
  await requireAdmin("storage");
  return (
    <Page
      title="Free limits"
      lead="The day each free limit runs out at today's pace. It is measured every morning; you get a message when one is a month away, and at 60% and 80% full."
    >
      <Suspense fallback={<Wait h={640} />}>
        <Board />
      </Suspense>
    </Page>
  );
}

async function Board() {
  const { supabase } = await requireAdmin("storage");
  const day = today();
  const [{ data: snaps }, { data: space }, usage] = await Promise.all([
    supabase
      .from("storage_snapshots")
      .select("day, db_bytes, storage_bytes")
      .order("day", { ascending: false })
      .limit(120),
    supabase.rpc("admin_free_limits"),
    usageReport(35).catch(() => null),
  ]);
  const got = (space ?? {}) as Partial<Space>;
  const rows = limitsFrom({
    today: day,
    snaps: (snaps ?? []).reverse(),
    usage,
    maps: got.maps ?? 0,
  });
  return (
    <>
      <Runway rows={rows} today={day} />
      <Fills space={got} />
      <LimitCards rows={rows} today={day} />
    </>
  );
}
