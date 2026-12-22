import type { Metadata } from "next";
import { seoMeta } from "@/lib/seo/copy";
import { Car } from "lucide-react";
import { ModuleOff } from "@/components/ops/ModuleOff";
import { PageHero } from "@/components/ui/PageHero";
import { getColors } from "@/lib/colors/server";
import { pageFeed } from "@/lib/pages/live";
import { getSiteDefaults } from "@/lib/settings";
import { ChaseLive } from "./ChaseLive";

export const generateMetadata = (): Promise<Metadata> =>
  seoMeta(
    "/storm-chasing-outlook",
    "Storm Chasing Outlook",
    "Today's two best places to chase, why, what kind of storms, how the day could bust, and how it ranks against the year.",
  );
// The page is served from the edge and opens at once; the day's outlook (the same for everyone,
// held at the edge for five minutes) loads beside it instead of the page being built per visit.
export const dynamic = "force-static";

export default async function StormChasingOutlook() {
  const { disabled } = await getSiteDefaults();
  if (disabled.includes("chase"))
    return (
      <main className="mx-auto max-w-2xl px-4 pt-4 pb-28">
        <ModuleOff label="Storm Chasing Outlook" />
      </main>
    );
  const [feed, colors] = await Promise.all([
    pageFeed("storm-chasing-outlook"),
    getColors(),
  ]);
  return (
    <main className="mx-auto max-w-2xl px-4 pt-4 pb-28">
      <PageHero
        icon={<Car aria-hidden />}
        eyebrow={["SPC", "Chase targets"]}
        title="Storm Chasing Outlook"
        subtitle="Today's two best places to chase, why, what kind of storms, how the day could bust, and how it ranks against the year."
      />
      <ChaseLive copy={feed} colors={colors} />
    </main>
  );
}
