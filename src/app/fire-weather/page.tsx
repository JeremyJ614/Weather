import type { Metadata } from "next";
import { seoMeta } from "@/lib/seo/copy";
import { Flame } from "lucide-react";
import { ModuleOff } from "@/components/ops/ModuleOff";
import { PageHero } from "@/components/ui/PageHero";
import { getColors } from "@/lib/colors/server";
import { pageCopy } from "@/lib/pages/live";
import { getSiteDefaults } from "@/lib/settings";
import { FireLive } from "./FireView";

export const generateMetadata = (): Promise<Metadata> =>
  seoMeta(
    "/fire-weather",
    "Fire Weather",
    "Active wildfires with their burn areas, the fires nearest you, and where weather favors new fires today and tomorrow.",
  );

export default async function FireWeather() {
  const { disabled } = await getSiteDefaults();
  const off = disabled.includes("fire");
  const [copy, colors] = await Promise.all([
    off ? null : pageCopy("fire-weather"),
    getColors(),
  ]);
  return (
    <main className="mx-auto max-w-2xl px-4 pt-4 pb-28">
      <PageHero
        icon={<Flame aria-hidden />}
        eyebrow={["NIFC", "SPC Fire Weather"]}
        title="Fire Weather"
        subtitle="Active wildfires with their burn areas, the fires nearest you, and where weather favors new fires today and tomorrow."
      />
      {copy ? (
        <FireLive copy={copy} colors={colors} />
      ) : (
        <ModuleOff label="Fire Weather" />
      )}
    </main>
  );
}
