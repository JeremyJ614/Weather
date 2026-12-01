import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/lib/auth/admin-guard";
import { EVENTS } from "@/features/stormscope/events";
import { purgeExpired, type ArSave } from "./actions";
import { ArLab } from "./ArLab";

export const metadata: Metadata = { title: "AR · Admin · StormSync Media" };
export const dynamic = "force-dynamic";

/**
 * Admin → AR (Fix list #44 Weather 8), the founder only: the newest 3D radar scan from the
 * nearest radar, built on the phone from NOAA's Level II archive and laid over the camera, or a
 * StormScope History storm placed in front of you. Nothing saves on its own.
 */
export default async function ArAdmin() {
  const { supabase, isFounder } = await requireAdmin();
  if (!isFounder) notFound();
  await purgeExpired().catch(() => undefined);
  const { data } = await supabase
    .from("ar_saves")
    .select("id,name,radar,scan_at,path,bytes,expires_at,created_at")
    .order("created_at", { ascending: false })
    .limit(50);
  return (
    <div className="grid gap-4">
      <header className="grid gap-1">
        <h1 className="text-2xl font-bold text-accent">AR</h1>
        <p className="text-sm text-muted">
          Only you see this. Build the newest 3D scan from the radar nearest
          you, or open a famous storm, then point your phone at the sky. Nothing
          is saved unless you save it.
        </p>
      </header>
      <ArLab
        saves={(data ?? []) as ArSave[]}
        events={EVENTS.filter((e) => !e.reflOnly).map((e) => ({
          slug: e.slug,
          name: e.name,
          when: e.when,
          radar: e.radar,
          base: e.base,
        }))}
      />
    </div>
  );
}
