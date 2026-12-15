import { readsForTerms } from "@/lib/seo/related";
import { Breadcrumbs } from "@/components/seo/Breadcrumbs";
import type { Metadata } from "next";
import { seoMeta } from "@/lib/seo/copy";
import { BookA } from "lucide-react";
import { ModuleOff } from "@/components/ops/ModuleOff";
import { FrontDoorCta } from "@/features/account/FrontDoorCta";
import { PageHero } from "@/components/ui/PageHero";
import { getSiteDefaults } from "@/lib/settings";
import { TERMS, termIds } from "@/lib/glossary/terms";
import { JsonLd } from "@/components/seo/JsonLd";
import { termSet } from "@/lib/seo/schema";
import { GlossaryView } from "./GlossaryView";

export const generateMetadata = (): Promise<Metadata> =>
  seoMeta(
    "/weather-glossary",
    "Weather Glossary",
    "Every term on the site in plain words: what it measures, the units, and the numbers that matter.",
  );

export default async function WeatherGlossary() {
  const { disabled } = await getSiteDefaults();
  const off = disabled.includes("glossary");
  return (
    <main className="mx-auto max-w-2xl px-4 pt-4 pb-28">
      <Breadcrumbs trail={[{ name: "Weather Glossary" }]} />
      <PageHero
        icon={<BookA aria-hidden />}
        eyebrow={["Learn", `${TERMS.length} terms`]}
        title="Weather Glossary"
        subtitle="Every term on the site in plain words: what it measures, the units, and the numbers that matter."
      />
      <FrontDoorCta what="the Weather Glossary" />
      {off ? (
        <ModuleOff label="Weather Glossary" />
      ) : (
        <>
          <GlossaryView reads={readsForTerms()} />
          <JsonLd
            data={termSet(
              TERMS.map((t, i) => ({
                term: t.term,
                desc: t.desc,
                id: termIds()[i],
              })),
            )}
          />
        </>
      )}
    </main>
  );
}
