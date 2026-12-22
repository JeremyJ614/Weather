import type { Metadata } from "next";
import { preload } from "react-dom";
import { seoMeta } from "@/lib/seo/copy";
import { History } from "lucide-react";
import { ModuleOff } from "@/components/ops/ModuleOff";
import { PageHero } from "@/components/ui/PageHero";
import { getColors } from "@/lib/colors/server";
import { nationalFor } from "@/lib/map/settings";
import { getMapConfig } from "@/lib/map/settings-server";
import { getSiteDefaults } from "@/lib/settings";
import { tornadoHome } from "@/lib/tornado/home";
import { HistoryView } from "./HistoryView";

export const generateMetadata = (): Promise<Metadata> =>
  seoMeta(
    "/severe-weather-history",
    "Severe Weather History",
    "Every surveyed tornado track and every severe warning, by day, month or year, on one fast map, and the Tornado Database: every tornado in every US county since 1950.",
  );

export default async function SevereWeatherHistory() {
  const [{ disabled }, colors, db, map] = await Promise.all([
    getSiteDefaults(),
    getColors(),
    tornadoHome(),
    getMapConfig(),
  ]);
  const year = new Date().getUTCFullYear();
  const look = nationalFor(map.settings, "severe-weather-history");
  const first =
    look === "flat"
      ? undefined
      : `/api/history/first?m=${look}&y=${year}${map.cv ? `&cv=${map.cv}` : ""}`;
  // Asked for along with the page: the first map ready drawn, and the data it is drawn from.
  if (!disabled.includes("history")) {
    if (first) preload(first, { as: "image", fetchPriority: "high" });
    for (const url of ["/api/maps/base", `/api/history/tornadoes?year=${year}`])
      preload(url, { as: "fetch", crossOrigin: "anonymous" });
  }
  return (
    <main className="mx-auto max-w-2xl px-4 pt-4 pb-28">
      <PageHero
        icon={<History aria-hidden />}
        eyebrow={["NWS surveys", "Warning archive"]}
        title="Severe Weather History"
        subtitle="Every surveyed tornado track and every severe warning, by day, month or year, on one fast map, and every county's tornado record since 1950."
      />
      {disabled.includes("history") ? (
        <ModuleOff label="Severe Weather History" />
      ) : (
        <HistoryView
          colors={colors}
          year={year}
          first={first}
          db={disabled.includes("tornado-database") ? null : db}
        />
      )}
    </main>
  );
}
