import type { Metadata } from "next";
import { Box } from "lucide-react";
import { seoMeta } from "@/lib/seo/copy";
import { PageHero } from "@/components/ui/PageHero";
import { ScopeView } from "./ScopeView";

export const generateMetadata = (): Promise<Metadata> =>
  seoMeta(
    "/stormscope",
    "StormScope 3D",
    "Real NEXRAD radar volumes in 3D: reflectivity, rotation, storm-relative velocity and debris signatures, built from Level II data.",
  );

export default async function StormScope({
  searchParams,
}: {
  searchParams: Promise<{ scan?: string }>;
}) {
  const { scan } = await searchParams;
  return (
    <main className="mx-auto max-w-2xl px-4 pt-4 pb-28">
      <PageHero
        icon={<Box aria-hidden />}
        eyebrow={["NEXRAD Level II", "Py-ART · three.js"]}
        title="StormScope 3D"
        subtitle="Real radar scans in 3D: reflectivity, rotation and storm-relative velocity, from NOAA's Level II data."
      />
      <ScopeView
        scan={scan && /^[A-Z0-9-]{4,40}$/.test(scan) ? scan : undefined}
      />
    </main>
  );
}
