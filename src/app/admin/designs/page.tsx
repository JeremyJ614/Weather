import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth/admin-guard";
import { cleanDesigns } from "@/lib/designs";
import { DesignSwitches } from "./DesignSwitches";

export const metadata: Metadata = {
  title: "Designs · Admin · StormSync Media",
};

/** Admin → Designs: every new look next to the one it replaced (upgrade list, 2026-12-23). */
export default async function DesignsAdminPage() {
  const { supabase } = await requireAdmin("menus");
  const { data } = await supabase
    .from("app_config")
    .select("value")
    .eq("key", "designs")
    .maybeSingle();
  return (
    <main className="mx-auto grid max-w-2xl gap-4 px-4 pt-6 pb-24">
      <h1 className="display text-3xl text-accent">Designs</h1>
      <p className="text-sm text-muted">
        When a part of the app gets a new look, the look it had before stays
        here. Tap one to put it on for everyone; it changes within a few seconds
        and nothing is lost either way.
      </p>
      <DesignSwitches initial={cleanDesigns(data?.value)} />
    </main>
  );
}
