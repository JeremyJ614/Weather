import type { Metadata } from "next";
import { seoMeta } from "@/lib/seo/copy";
import { Thermometer } from "lucide-react";
import { ModuleOff } from "@/components/ops/ModuleOff";
import { PageHero } from "@/components/ui/PageHero";
import { getColors } from "@/lib/colors/server";
import { pageCopy } from "@/lib/pages/live";
import { getSiteDefaults } from "@/lib/settings";
import { ExtremesLive } from "./ExtremesView";

export const generateMetadata = (): Promise<Metadata> =>
  seoMeta(
    "/climate-extremes",
    "Climate Extremes Tracker",
    "The hottest, coldest, windiest and stormiest readings in the country right now, and every record the Weather Service has reported this week.",
  );

// Served from the edge; the view swaps in the newest readings as it opens (lib/pages/live).
export const dynamic = "force-static";

export default async function ClimateExtremes() {
  const [{ disabled }, colors] = await Promise.all([
    getSiteDefaults(),
    getColors(),
  ]);
  const hero = (
    <PageHero
      icon={<Thermometer aria-hidden />}
      eyebrow={["ASOS stations", "NWS record reports"]}
      title="Climate Extremes"
      subtitle="The hottest, coldest, windiest and stormiest readings in the country right now, and every record the Weather Service has reported this week."
    />
  );
  if (disabled.includes("extremes"))
    return (
      <main className="mx-auto max-w-2xl px-4 pt-4 pb-28">
        {hero}
        <ModuleOff label="Climate Extremes" />
      </main>
    );
  const copy = await pageCopy("climate-extremes");
  return (
    <main className="mx-auto max-w-2xl px-4 pt-4 pb-28">
      {hero}
      <ExtremesLive copy={copy} colors={colors} />
    </main>
  );
}
