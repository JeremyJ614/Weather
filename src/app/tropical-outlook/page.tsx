import type { Metadata } from "next";
import { seoMeta } from "@/lib/seo/copy";
import { Orbit } from "lucide-react";
import { ModuleOff } from "@/components/ops/ModuleOff";
import { PageHero } from "@/components/ui/PageHero";
import { getColors } from "@/lib/colors/server";
import { pageCopy } from "@/lib/pages/live";
import { getSiteDefaults } from "@/lib/settings";
import { TropicalLive } from "./TropicalView";

export const generateMetadata = (): Promise<Metadata> =>
  seoMeta(
    "/tropical-outlook",
    "Tropical Outlook",
    "Active storms with their cones and watches, where new ones may form in the next 7 days, and live satellite.",
  );

export default async function TropicalOutlook() {
  const { disabled } = await getSiteDefaults();
  const off = disabled.includes("tropical");
  const [copy, colors] = await Promise.all([
    off ? null : pageCopy("tropical-outlook"),
    getColors(),
  ]);
  return (
    <main className="mx-auto max-w-2xl px-4 pt-4 pb-28">
      <PageHero
        icon={<Orbit aria-hidden />}
        eyebrow={["NHC", "JTWC", "Every basin"]}
        title="Tropical Outlook"
        subtitle="Every hurricane, typhoon and cyclone on Earth with its cone and watches, where new ones may form in the next 7 days, and live satellite."
      />
      {copy ? (
        <TropicalLive copy={copy} colors={colors} />
      ) : (
        <ModuleOff label="Tropical Outlook" />
      )}
    </main>
  );
}
