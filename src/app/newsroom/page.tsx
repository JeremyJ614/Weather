import type { Metadata } from "next";
import { Clapperboard } from "lucide-react";
import { seoMeta } from "@/lib/seo/copy";
import { PageHero } from "@/components/ui/PageHero";
import { Room } from "./Room";

export const generateMetadata = (): Promise<Metadata> =>
  seoMeta(
    "/newsroom",
    "Newsroom",
    "Build a TV weather forecast in minutes: twenty broadcast graphics made from live data for any town, a script written for you, a teleprompter and pictures ready to air.",
  );

export default function NewsroomPage() {
  return (
    <main className="mx-auto max-w-2xl px-4 pt-4 pb-28 min-[1000px]:max-w-6xl">
      <PageHero
        icon={<Clapperboard aria-hidden />}
        eyebrow={["NOAA MRMS · HRRR · NBM", "NWS · SPC · ACIS"]}
        title="Newsroom"
        subtitle="Build a TV weather forecast in minutes. Twenty broadcast graphics made from live data, a script written from the same numbers, and a teleprompter to read it from."
      />
      <Room />
    </main>
  );
}
