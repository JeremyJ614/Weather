import type { Metadata } from "next";
import { Sprout } from "lucide-react";
import { seoMeta } from "@/lib/seo/copy";
import { ModuleOff } from "@/components/ops/ModuleOff";
import { PageHero } from "@/components/ui/PageHero";
import { getColors } from "@/lib/colors/server";
import { getSiteDefaults } from "@/lib/settings";
import { FarmView } from "./FarmView";

export const generateMetadata = (): Promise<Metadata> =>
  seoMeta(
    "/farm-garden",
    "Farm & Garden Weather",
    "Growing degree days for your crop, soil temperature and moisture, frost and freeze nights, spray windows and when fields can be worked.",
  );

export default async function FarmGarden() {
  const { disabled } = await getSiteDefaults();
  return (
    <main className="mx-auto max-w-2xl px-4 pt-4 pb-28">
      <PageHero
        icon={<Sprout aria-hidden />}
        eyebrow={["Open-Meteo soil model", "Regional Climate Centers"]}
        title="Farm & Garden Weather"
        subtitle="Growing degree days for your crop, soil temperature and moisture, frost and freeze nights, spray windows and when fields can be worked."
      />
      {disabled.includes("farm") ? (
        <ModuleOff label="Farm & Garden Weather" />
      ) : (
        <FarmView colors={await getColors()} />
      )}
    </main>
  );
}
