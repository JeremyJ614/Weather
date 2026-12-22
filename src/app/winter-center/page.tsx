import type { Metadata } from "next";
import { seoMeta } from "@/lib/seo/copy";
import { Snowflake } from "lucide-react";
import { ModuleOff } from "@/components/ops/ModuleOff";
import { PageHero } from "@/components/ui/PageHero";
import { getColors } from "@/lib/colors/server";
import { pageCopy } from "@/lib/pages/live";
import { getSiteDefaults } from "@/lib/settings";
import { OVERLAYS, OVERLAY_GROUPS } from "@/lib/winter/data";
import { WinterLive } from "./WinterView";

export const generateMetadata = (): Promise<Metadata> =>
  seoMeta(
    "/winter-center",
    "Winter Center",
    "How bad winter weather gets and where, the odds of heavy snow and ice, what is in effect, and hour by hour where you are.",
  );

export default async function WinterCenter() {
  const { disabled } = await getSiteDefaults();
  const off = disabled.includes("winter");
  const [copy, colors] = await Promise.all([
    off ? null : pageCopy("winter-center"),
    getColors(),
  ]);
  return (
    <main className="mx-auto max-w-2xl px-4 pt-4 pb-28">
      <PageHero
        icon={<Snowflake aria-hidden />}
        eyebrow={["WPC", "Winter Weather"]}
        title="Winter Center"
        subtitle="How bad winter weather gets and where, the odds of heavy snow and ice, what is in effect, and hour by hour where you are."
      />
      {!copy ? (
        <ModuleOff label="Winter Center" />
      ) : (
        <WinterLive
          copy={copy}
          groups={[...OVERLAY_GROUPS]}
          overlays={Object.entries(OVERLAYS).map(([id, o]) => ({
            id,
            group: o.group,
            key: o.key,
            hours: o.hours ?? null,
            label: o.label,
            note: o.note,
            bounds: o.bounds,
          }))}
          colors={colors}
        />
      )}
    </main>
  );
}
