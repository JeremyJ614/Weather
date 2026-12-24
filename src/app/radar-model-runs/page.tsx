import type { Metadata } from "next";
import { seoMeta } from "@/lib/seo/copy";
import { Radar } from "lucide-react";
import { ModuleOff } from "@/components/ops/ModuleOff";
import { PageHero } from "@/components/ui/PageHero";
import { getColors } from "@/lib/colors/server";
import { getSiteDefaults } from "@/lib/settings";
import { GlobeSlot } from "@/features/globe/GlobeSlot";
import { RadarView } from "./RadarView";

export const generateMetadata = (): Promise<Metadata> =>
  seoMeta(
    "/radar-model-runs",
    "Radar & Model Runs",
    "Looping radar, MRMS and satellite, HRRR, RRFS, GFS, Euro and ensemble maps drawn from the models' own files, a 15-minute nowcast, and every model's forecast for your spot.",
  );

export default async function RadarModelRuns() {
  const [{ disabled }, colors] = await Promise.all([
    getSiteDefaults(),
    getColors(),
  ]);
  return (
    <main className="mx-auto max-w-2xl px-4 pt-4 pb-28">
      <PageHero
        icon={<Radar aria-hidden />}
        eyebrow={["NEXRAD · MRMS · GOES", "NOAA models · Euro"]}
        title="Radar & Model Runs"
        subtitle="Looping radar, MRMS and satellite, HRRR, RRFS, GFS, Euro and ensemble maps drawn from the models' own files, a 15-minute nowcast, and every model's forecast for your spot."
      />
      {disabled.includes("radar") ? (
        <ModuleOff label="Radar & Model Runs" />
      ) : (
        <RadarView colors={colors} jet={<GlobeSlot slot="radar-jet" />} />
      )}
    </main>
  );
}
