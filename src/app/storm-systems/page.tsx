import type { Metadata } from "next";
import { Wind } from "lucide-react";
import { seoMeta } from "@/lib/seo/copy";
import { PageHero } from "@/components/ui/PageHero";
import { ModuleOff } from "@/components/ops/ModuleOff";
import { getColors } from "@/lib/colors/server";
import { getSiteDefaults } from "@/lib/settings";
import { SystemsView } from "./SystemsView";

export const generateMetadata = (): Promise<Metadata> =>
  seoMeta(
    "/storm-systems",
    "Storm Systems Tracker",
    "Every big low and high on the map, named and tracked for 7 days by two models, with fronts and a bomb cyclone meter.",
  );
export const revalidate = 1800;

export default async function StormSystems() {
  const [{ disabled }, colors] = await Promise.all([
    getSiteDefaults(),
    getColors(),
  ]);
  return (
    <main className="mx-auto max-w-3xl px-4 pt-4 pb-28">
      <PageHero
        icon={<Wind aria-hidden />}
        eyebrow={["WPC", "GFS", "ECMWF"]}
        title="Storm Systems Tracker"
        subtitle="Every big low and high on the map, named and tracked for 7 days by two models, with fronts and a bomb cyclone meter."
      />
      {disabled.includes("storm-systems") ? (
        <ModuleOff label="The Storm Systems Tracker" />
      ) : (
        <SystemsView colors={colors} />
      )}
    </main>
  );
}
