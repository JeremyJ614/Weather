import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/lib/auth/admin-guard";
import { cleanMapSettings } from "@/lib/map/settings";
import { cleanGlobes } from "@/lib/map/globes";
import { AdminTabs } from "@/components/admin/AdminTabs";
import { MapsForm } from "./MapsForm";
import { ViewEditor } from "./ViewEditor";
import { GlobesForm } from "../globes/GlobesForm";

export const metadata: Metadata = {
  title: "Maps & Globes · Admin · StormSync Media",
};

/** Admin → Maps & Globes: basemaps per page, each page's opening view, and the globes. */
export default async function MapsAdmin() {
  const { supabase } = await requireAdmin("maps");
  const { data } = await supabase
    .from("app_config")
    .select("key, value")
    .in("key", ["map_settings", "globe_settings"]);
  const val = (k: string) => data?.find((r) => r.key === k)?.value;
  const settings = cleanMapSettings(val("map_settings"));
  return (
    <main className="mx-auto grid max-w-2xl grid-cols-[minmax(0,1fr)] gap-4 px-4 pt-6 pb-24">
      <section className="grid gap-2">
        <h1 className="display text-3xl text-accent">Maps &amp; Globes</h1>
        <p className="text-sm text-muted">
          Only you choose the maps: visitors see the map, 3D and Globe View you
          set here. Each map&apos;s colors are in Map &amp; data colors.
        </p>
        <Link
          href="/admin/maps/tropics-globe"
          className="text-sm font-bold text-accent"
        >
          Example for your approval: the live 3D tropics globe →
        </Link>
      </section>
      <AdminTabs
        tabs={[
          {
            id: "maps",
            label: "Maps",
            panel: <MapsForm settings={settings} />,
          },
          {
            id: "views",
            label: "Page views",
            panel: <ViewEditor settings={settings} />,
          },
          {
            id: "globes",
            label: "Globes",
            panel: <GlobesForm slots={cleanGlobes(val("globe_settings"))} />,
          },
        ]}
      />
    </main>
  );
}
