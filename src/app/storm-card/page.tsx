import type { Metadata } from "next";
import { Sparkles } from "lucide-react";
import { seoMeta } from "@/lib/seo/copy";
import { PageHero } from "@/components/ui/PageHero";
import { ModuleOff } from "@/components/ops/ModuleOff";
import { getColors } from "@/lib/colors/server";
import { getSiteDefaults } from "@/lib/settings";
import { cardFor, latestCard } from "@/lib/stormcard/data";
import { CardPage } from "./CardPage";

export const generateMetadata = (): Promise<Metadata> =>
  seoMeta(
    "/storm-card",
    "Storm of the Day",
    "Every storm day's strongest storm as a collectible card: its radar portrait, track, hail, wind, tornadoes and a rarity from Common to Legendary.",
  );
export const revalidate = 900;

export default async function StormCardPage({
  searchParams,
}: {
  searchParams: Promise<{ day?: string }>;
}) {
  const { day } = await searchParams;
  const [{ disabled }, colors, card] = await Promise.all([
    getSiteDefaults(),
    getColors(),
    day && /^\d{4}-\d{2}-\d{2}$/.test(day) ? cardFor(day) : latestCard(),
  ]);
  return (
    <main className="mx-auto max-w-3xl px-4 pt-4 pb-28">
      <PageHero
        icon={<Sparkles aria-hidden />}
        eyebrow={["SPC reports", "Radar archive", "Daily"]}
        title="Storm of the Day"
        subtitle="Each storm day's strongest storm becomes a card. Tilt it to see the foil, and collect it to keep it."
      />
      {disabled.includes("storm-card") ? (
        <ModuleOff label="Storm of the Day" />
      ) : (
        <CardPage card={card} colors={colors} />
      )}
    </main>
  );
}
