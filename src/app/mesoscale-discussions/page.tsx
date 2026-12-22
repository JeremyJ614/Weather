import type { Metadata } from "next";
import { preload } from "react-dom";
import { seoMeta } from "@/lib/seo/copy";
import { ScanEye } from "lucide-react";
import { ModuleOff } from "@/components/ops/ModuleOff";
import { PageHero } from "@/components/ui/PageHero";
import { getSiteDefaults } from "@/lib/settings";
import { MdView } from "./MdView";

export const generateMetadata = (): Promise<Metadata> =>
  seoMeta(
    "/mesoscale-discussions",
    "Mesoscale Discussions",
    "What SPC forecasters are watching develop in the next few hours, and how likely a watch is.",
  );

export default async function MesoscaleDiscussions() {
  const { disabled } = await getSiteDefaults();
  const off = disabled.includes("md");
  // Minutes matter here, so the page never shows a saved copy: the feed (held at the edge for
  // two minutes) starts loading with the page.
  if (!off) preload("/api/spc/md", { as: "fetch", crossOrigin: "anonymous" });
  return (
    <main className="mx-auto max-w-2xl px-4 pt-4 pb-28">
      <PageHero
        icon={<ScanEye aria-hidden />}
        eyebrow={["SPC", "Short-fuse"]}
        title="Mesoscale Discussions"
        subtitle="What SPC forecasters are watching develop in the next few hours, and how likely a watch is."
      />
      {off ? <ModuleOff label="Mesoscale Discussions" /> : <MdView />}
    </main>
  );
}
