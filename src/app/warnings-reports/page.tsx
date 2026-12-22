import type { Metadata } from "next";
import { preload } from "react-dom";
import { seoMeta } from "@/lib/seo/copy";
import { Radio, Siren } from "lucide-react";
import { ModuleOff } from "@/components/ops/ModuleOff";
import { PageHero } from "@/components/ui/PageHero";
import { HomeTabs } from "@/features/news/HomeTabs";
import { getSiteDefaults } from "@/lib/settings";
import { pick } from "@/lib/colors/pick";
import { getColors } from "@/lib/colors/server";
import { KIND, type ReportKind } from "@/lib/warnings/reports";
import { ReportsView } from "./ReportsView";
import { ShareWarn } from "./ShareWarn";
import { WarningsView } from "./WarningsView";

export const generateMetadata = (): Promise<Metadata> =>
  seoMeta(
    "/warnings-reports",
    "Warnings & Reports",
    "What the Weather Service has warned, and what people on the ground have actually reported.",
  );

/*
 * Served from the edge, with no warnings written into it: a warning is news for minutes, and
 * rebuilding this page every minute used up the free plan's cache writes (free limits,
 * 2026-12-22). The list starts loading with the page, from a feed the edge holds for a minute.
 */
export const dynamic = "force-static";

export default async function WarningsReports() {
  const { disabled } = await getSiteDefaults();
  const off = disabled.includes("warnings");
  if (!off)
    for (const feed of ["/api/warnings", "/api/warnings/map"])
      preload(feed, { as: "fetch", crossOrigin: "anonymous" });
  const colors = await getColors();
  const kinds = Object.fromEntries(
    Object.entries(KIND).map(([k, v]) => [
      k,
      pick(colors, `report:${k}`, v.color),
    ]),
  ) as Record<ReportKind, string>;
  return (
    <main className="mx-auto max-w-2xl px-4 pt-4 pb-28">
      <PageHero
        icon={<Siren aria-hidden />}
        eyebrow={["NWS alerts", "Local Storm Reports"]}
        title="Warnings & Reports"
        subtitle="What the Weather Service has warned, and what people on the ground have actually reported."
      />
      {off ? (
        <ModuleOff label="Warnings & Reports" />
      ) : (
        <>
          <ShareWarn kinds={kinds} />
          <HomeTabs
            variant="arcade"
            label="Warnings and reports"
            tabs={[
              {
                id: "wr-warnings",
                label: "Active Warnings",
                sub: "Every alert, most serious first",
                icon: <Siren aria-hidden />,
                panel: <WarningsView />,
              },
              {
                id: "wr-reports",
                label: "Storm Reports",
                sub: "What people saw on the ground",
                icon: <Radio aria-hidden />,
                panel: <ReportsView colors={kinds} />,
              },
            ]}
          />
        </>
      )}
    </main>
  );
}
