import type { Metadata } from "next";
import { Satellite } from "lucide-react";
import { seoMeta } from "@/lib/seo/copy";
import { ModuleOff } from "@/components/ops/ModuleOff";
import { PageHero } from "@/components/ui/PageHero";
import { getColors } from "@/lib/colors/server";
import { getSiteDefaults } from "@/lib/settings";
import { PassesView } from "./PassesView";

export const generateMetadata = (): Promise<Metadata> =>
  seoMeta(
    "/satellite-passes",
    "Space Station & Satellite Passes",
    "When the International Space Station and the brightest satellites fly over you, which passes you can see, and how good the sky will be.",
  );

export default async function SatellitePasses() {
  const { disabled } = await getSiteDefaults();
  const off = disabled.includes("sky");
  return (
    <main className="mx-auto max-w-2xl px-4 pt-4 pb-28">
      <PageHero
        icon={<Satellite aria-hidden />}
        eyebrow={["Space station · Satellites", "Night sky"]}
        title="Space Station & Satellite Passes"
        subtitle="When the International Space Station and the brightest satellites fly over you, and which passes you can see by eye."
      />
      {off ? (
        <ModuleOff label="Space Station & Satellite Passes" />
      ) : (
        <PassesView colors={await getColors()} />
      )}
    </main>
  );
}
