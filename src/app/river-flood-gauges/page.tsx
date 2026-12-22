import type { Metadata } from "next";
import { seoMeta } from "@/lib/seo/copy";
import { Droplets } from "lucide-react";
import { ModuleOff } from "@/components/ops/ModuleOff";
import { PageHero } from "@/components/ui/PageHero";
import { getColors } from "@/lib/colors/server";
import { pageCopy } from "@/lib/pages/live";
import { getSiteDefaults } from "@/lib/settings";
import { RiversLive } from "./RiversView";

export const generateMetadata = (): Promise<Metadata> =>
  seoMeta(
    "/river-flood-gauges",
    "River & Flood Gauges",
    "Which rivers are flooding now, which flood next, and what the water reaches at every height.",
  );

export default async function RiverFloodGauges() {
  const { disabled } = await getSiteDefaults();
  const off = disabled.includes("rivers");
  const [copy, colors] = await Promise.all([
    off ? null : pageCopy("river-flood-gauges"),
    getColors(),
  ]);
  return (
    <main className="mx-auto max-w-2xl px-4 pt-4 pb-28">
      <PageHero
        icon={<Droplets aria-hidden />}
        eyebrow={["NWS", "River forecasts"]}
        title="River & Flood Gauges"
        subtitle="Which rivers are flooding now, which flood next, and what the water reaches at every height."
      />
      {copy ? (
        <RiversLive copy={copy} colors={colors} />
      ) : (
        <ModuleOff label="River & Flood Gauges" />
      )}
    </main>
  );
}
