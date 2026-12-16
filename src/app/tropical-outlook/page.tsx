import type { Metadata } from "next";
import { seoMeta } from "@/lib/seo/copy";
import { Orbit } from "lucide-react";
import { ModuleOff } from "@/components/ops/ModuleOff";
import { PageHero } from "@/components/ui/PageHero";
import { getColors } from "@/lib/colors/server";
import { getSiteDefaults } from "@/lib/settings";
import { getOutlook } from "@/lib/tropical/nhc";
import { WORLD_BASINS } from "@/lib/tropical/jtwc";
import { worldStorms } from "@/lib/tropical/world";
import { TropicalView } from "./TropicalView";

export const generateMetadata = (): Promise<Metadata> =>
  seoMeta(
    "/tropical-outlook",
    "Tropical Outlook",
    "Active storms with their cones and watches, where new ones may form in the next 7 days, and live satellite.",
  );
export const revalidate = 600;

export default async function TropicalOutlook() {
  const { disabled } = await getSiteDefaults();
  const off = disabled.includes("tropical");
  const colors = await getColors();
  const [data, world] = off
    ? [null, null]
    : await Promise.all([
        getOutlook(colors).catch(() => null),
        worldStorms().catch(() => null),
      ]);
  return (
    <main className="mx-auto max-w-2xl px-4 pt-4 pb-28">
      <PageHero
        icon={<Orbit aria-hidden />}
        eyebrow={["NHC", "JTWC", "Every basin"]}
        title="Tropical Outlook"
        subtitle="Every hurricane, typhoon and cyclone on Earth with its cone and watches, where new ones may form in the next 7 days, and live satellite."
      />
      {off ? (
        <ModuleOff label="Tropical Outlook" />
      ) : data ? (
        <TropicalView
          data={data}
          colors={colors}
          world={
            world?.map((w) => ({
              code: w.code,
              title: w.title,
              mph: w.mph,
              kt: w.kt,
              where: WORLD_BASINS[w.basin],
              source: w.source,
              lat: w.lat,
              lon: w.lon,
              gustKt: w.gustKt,
              pressure: w.pressure,
              dir: w.dir,
              speedMph: w.speedMph,
              valid: w.valid,
              peakKt: w.forecast.length
                ? Math.max(...w.forecast.map((f) => f.kt))
                : null,
            })) ?? null
          }
        />
      ) : (
        <p className="text-muted">
          The National Hurricane Center feed isn&apos;t answering right now. Try
          again in a few minutes.
        </p>
      )}
    </main>
  );
}
