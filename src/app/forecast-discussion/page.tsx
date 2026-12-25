import type { Metadata } from "next";
import { seoMeta } from "@/lib/seo/copy";
import { MessageSquareText } from "lucide-react";
import { ModuleOff } from "@/components/ops/ModuleOff";
import { PageHero } from "@/components/ui/PageHero";
import { IsobarField } from "@/features/living/isobars/IsobarField";
import { getSiteDefaults } from "@/lib/settings";
import { Discussion } from "./Discussion";

export const generateMetadata = (): Promise<Metadata> =>
  seoMeta(
    "/forecast-discussion",
    "Forecast Discussion",
    "The forecaster's own reasoning behind your forecast: what they see, what worries them, and how sure they are.",
  );

export default async function ForecastDiscussion() {
  const { disabled } = await getSiteDefaults();
  return (
    <main className="mx-auto max-w-2xl px-4 pt-4 pb-28">
      <IsobarField>
        <PageHero
          icon={<MessageSquareText aria-hidden />}
          eyebrow={["NWS Area Forecast Discussion"]}
          title="Forecast Discussion"
          subtitle="The forecaster's own reasoning behind your forecast: what they see, what worries them, and how sure they are."
        />
      </IsobarField>
      {disabled.includes("discussion") ? (
        <ModuleOff label="Forecast Discussion" />
      ) : (
        <Discussion />
      )}
    </main>
  );
}
