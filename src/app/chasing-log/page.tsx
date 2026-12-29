import type { Metadata } from "next";
import { seoMeta } from "@/lib/seo/copy";
import { Suspense } from "react";
import { Route } from "lucide-react";
import { ModuleOff } from "@/components/ops/ModuleOff";
import { PageHero } from "@/components/ui/PageHero";
import { getViewer } from "@/lib/auth/viewer";
import { getColors } from "@/lib/colors/server";
import { getSiteDefaults } from "@/lib/settings";
import { supabaseServer } from "@/lib/supabase/server";
import { ChaseLogView, type ChaseRow } from "./ChaseLogView";

export const generateMetadata = (): Promise<Metadata> =>
  seoMeta(
    "/chasing-log",
    "Storm Chasing Log",
    "Add your chase tracks and replay each day against every tornado the NWS surveyed near you, in 2D or a 3D chase camera.",
  );

export default async function ChasingLog() {
  const [viewer, { disabled }, colors] = await Promise.all([
    getViewer(),
    getSiteDefaults(),
    getColors(),
  ]);
  let chases: ChaseRow[] = [];
  if (viewer.signedIn) {
    const { data } = await (
      await supabaseServer()
    )
      .from("chases")
      // The list's columns only (the route stays in `payload`), newest first; the log holds 30 at most.
      .select(
        "id,title,day,day_from,day_to,miles,tornadoes,strongest,duration_min,bbox,sketch,facts",
      )
      .eq("user_id", viewer.id!)
      .order("day", { ascending: false })
      .range(0, 29);
    chases = (data ?? []) as ChaseRow[];
  }
  return (
    <main className="mx-auto max-w-2xl px-4 pt-4 pb-28">
      <PageHero
        icon={<Route aria-hidden />}
        eyebrow={["Your GPS", "NWS DAT", "IEM"]}
        title="Storm Chasing Log"
        subtitle="Add your chase tracks and replay each day against every tornado the NWS surveyed near you, in 2D or a 3D chase camera."
      />
      {disabled.includes("chaselog") ? (
        <ModuleOff label="Storm Chasing Log" />
      ) : (
        <Suspense>
          <ChaseLogView
            chases={chases}
            signedIn={viewer.signedIn}
            colors={colors}
          />
        </Suspense>
      )}
    </main>
  );
}
