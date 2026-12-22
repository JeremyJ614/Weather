import type { Metadata } from "next";
import { seoMeta } from "@/lib/seo/copy";
import { ThermometerSun } from "lucide-react";
import { ModuleOff } from "@/components/ops/ModuleOff";
import { PageHero } from "@/components/ui/PageHero";
import { getColors } from "@/lib/colors/server";
import { pageCopy } from "@/lib/pages/live";
import { getSiteDefaults } from "@/lib/settings";
import { HazardsLive } from "./HazardsView";

export const generateMetadata = (): Promise<Metadata> =>
  seoMeta(
    "/hazards-droughts",
    "Hazards & Droughts",
    "What could go wrong 3 to 14 days out, where it is dry, and whether it is getting better or worse.",
  );

export default async function HazardsDroughts() {
  const { disabled } = await getSiteDefaults();
  const off = disabled.includes("hazards");
  const [copy, colors] = await Promise.all([
    off ? null : pageCopy("hazards-droughts"),
    getColors(),
  ]);
  return (
    <main className="mx-auto max-w-2xl px-4 pt-4 pb-28">
      <PageHero
        icon={<ThermometerSun aria-hidden />}
        eyebrow={["CPC", "Drought Monitor"]}
        title="Hazards & Droughts"
        subtitle="What could go wrong 3 to 14 days out, where it is dry, and whether it is getting better or worse."
      />
      {copy ? (
        <HazardsLive copy={copy} colors={colors} />
      ) : (
        <ModuleOff label="Hazards & Droughts" />
      )}
    </main>
  );
}
