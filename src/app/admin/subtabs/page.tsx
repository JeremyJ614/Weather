import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth/admin-guard";
import { cleanLabels } from "@/lib/ui/labels";
import { SubtabsAdmin } from "./SubtabsAdmin";

export const metadata: Metadata = {
  title: "Subtab names · Admin · StormSync Media",
};
export const dynamic = "force-dynamic";

/** Admin → Subtab names: rename any page's subtabs (page names are in Menus & theme). */
export default async function Subtabs() {
  const { supabase } = await requireAdmin("menus");
  const { data } = await supabase
    .from("app_config")
    .select("value")
    .eq("key", "ui_labels")
    .maybeSingle();
  return (
    <main className="mx-auto grid max-w-2xl grid-cols-[minmax(0,1fr)] gap-4 px-4 pt-6 pb-24">
      <section className="grid gap-2">
        <h1 className="display text-3xl text-accent">Subtab names</h1>
        <p className="text-sm text-muted">
          Rename the subtabs on any page. Page names themselves are in Menus
          &amp; theme.
        </p>
      </section>
      <SubtabsAdmin tabs={cleanLabels(data?.value).tabs} />
    </main>
  );
}
