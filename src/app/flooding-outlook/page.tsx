import type { Metadata } from "next";
import { seoMeta } from "@/lib/seo/copy";
import { Waves } from "lucide-react";
import { ModuleOff } from "@/components/ops/ModuleOff";
import { PageHero } from "@/components/ui/PageHero";
import { getColors } from "@/lib/colors/server";
import { pageCopy } from "@/lib/pages/live";
import { getSiteDefaults } from "@/lib/settings";
import { FloodLive } from "./FloodView";

export const generateMetadata = (): Promise<Metadata> =>
  seoMeta(
    "/flooding-outlook",
    "Flooding Outlook",
    "Where rain may outrun what the ground can take, five days out, tested at your location.",
  );

export default async function FloodingOutlook() {
  const { disabled } = await getSiteDefaults();
  const off = disabled.includes("flooding");
  const [copy, colors] = await Promise.all([
    off ? null : pageCopy("flooding-outlook"),
    getColors(),
  ]);
  return (
    <main className="mx-auto max-w-2xl px-4 pt-4 pb-28">
      <PageHero
        icon={<Waves aria-hidden />}
        eyebrow={["WPC", "Excessive Rainfall"]}
        title="Flooding Outlook"
        subtitle="Where rain may outrun what the ground can take, five days out, tested at your location."
      />
      {copy ? (
        <FloodLive copy={copy} colors={colors} />
      ) : (
        <ModuleOff label="Flooding Outlook" />
      )}
    </main>
  );
}
