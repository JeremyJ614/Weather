import type { Metadata } from "next";
import { Satellite } from "lucide-react";
import { seoMeta } from "@/lib/seo/copy";
import { PageHero } from "@/components/ui/PageHero";
import { StudioTabs } from "./StudioTabs";

export const generateMetadata = (): Promise<Metadata> =>
  seoMeta(
    "/satellite-studio",
    "Satellite Studio",
    "Live GOES-19 satellite in six views with a two-hour loop, radar, SPC risk and warnings on top, true color photographs of any day since 2000 with a before and after slider, and every band explained.",
  );

export default function SatelliteStudio() {
  return (
    <main className="mx-auto max-w-2xl px-4 pt-4 pb-28">
      <PageHero
        icon={<Satellite aria-hidden />}
        eyebrow={["NOAA GOES-19", "NASA GIBS · NOAA STAR"]}
        title="Satellite Studio"
        subtitle="Live GOES-19 satellite in six views with a two-hour loop, radar, SPC risk and warnings on top, plus true color photographs of any day since 2000 with a before and after slider."
      />
      <StudioTabs />
    </main>
  );
}
