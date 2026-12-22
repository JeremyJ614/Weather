import { GlobeSlot } from "@/features/globe/GlobeSlot";
import type { Metadata } from "next";
import { seoMeta } from "@/lib/seo/copy";
import { Wind } from "lucide-react";
import { ModuleOff } from "@/components/ops/ModuleOff";
import { PageHero } from "@/components/ui/PageHero";
import { getColors } from "@/lib/colors/server";
import { pageCopy } from "@/lib/pages/live";
import { getSiteDefaults } from "@/lib/settings";
import { PatternsLive } from "./PatternsView";

export const generateMetadata = (): Promise<Metadata> =>
  seoMeta(
    "/weather-patterns",
    "Weather Patterns",
    "The national picture today, the week ahead by region, and what has already happened: the past week, month and year, summed up.",
  );

export default async function WeatherPatterns() {
  const { disabled } = await getSiteDefaults();
  const off = disabled.includes("patterns");
  const [copy, colors] = await Promise.all([
    off ? null : pageCopy("weather-patterns"),
    getColors(),
  ]);
  return (
    <main className="mx-auto max-w-2xl px-4 pt-4 pb-28">
      <PageHero
        icon={<Wind aria-hidden />}
        eyebrow={["SPC", "WPC", "CPC", "Nationwide"]}
        title="Weather Patterns"
        subtitle="The national picture today, the week ahead by region, and what has already happened: the past week, month and year, summed up."
      />
      {!off && (
        <div className="mb-4">
          <GlobeSlot slot="weather-patterns" />
        </div>
      )}
      {copy ? (
        <PatternsLive copy={copy} colors={colors} />
      ) : (
        <ModuleOff label="Weather Patterns" />
      )}
    </main>
  );
}
