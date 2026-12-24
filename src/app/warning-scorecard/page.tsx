import type { Metadata } from "next";
import { Target } from "lucide-react";
import { seoMeta } from "@/lib/seo/copy";
import { PageHero } from "@/components/ui/PageHero";
import { ModuleOff } from "@/components/ops/ModuleOff";
import { getColors } from "@/lib/colors/server";
import { getSiteDefaults } from "@/lib/settings";
import { ScorecardView } from "./ScorecardView";

export const generateMetadata = (): Promise<Metadata> =>
  seoMeta(
    "/warning-scorecard",
    "Warning Scorecard",
    "How much warning every Weather Service office gives before a tornado, how often warnings catch one, and how that has changed since 2008.",
  );
export const revalidate = 604800;

export default async function WarningScorecard() {
  const [{ disabled }, colors] = await Promise.all([
    getSiteDefaults(),
    getColors(),
  ]);
  return (
    <main className="mx-auto max-w-3xl px-4 pt-4 pb-28">
      <PageHero
        icon={<Target aria-hidden />}
        eyebrow={["IEM Cow", "NWS", "Since 2008"]}
        title="Warning Scorecard"
        subtitle="How much warning every Weather Service office gives before a tornado, how often warnings catch one, and how that has changed since 2008."
      />
      {disabled.includes("warning-scorecard") ? (
        <ModuleOff label="The Warning Scorecard" />
      ) : (
        <ScorecardView colors={colors} />
      )}
    </main>
  );
}
