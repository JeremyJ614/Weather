import type { Metadata } from "next";
import { seoMeta } from "@/lib/seo/copy";
import { Brain, Map as MapIcon, Percent } from "lucide-react";
import { ModuleOff } from "@/components/ops/ModuleOff";
import { FrontDoorCta } from "@/features/account/FrontDoorCta";
import { PageHero } from "@/components/ui/PageHero";
import { pick } from "@/lib/colors/registry";
import { getColors } from "@/lib/colors/server";
import { PROB_STEPS, SPC_PALETTES } from "@/lib/colors/spc";
import { getSiteDefaults } from "@/lib/settings";
import { gameDate } from "@/lib/game/score";
import { MlOutlook } from "@/features/engines/LazyMlOutlook";
import { stateOf } from "@/lib/extras/items";
import { OutlookView, ProbabilityView, SpcTabs } from "./SpcViews";

export const generateMetadata = (): Promise<Metadata> =>
  seoMeta(
    "/spc-probability",
    "SPC & Probability",
    "Where the Storm Prediction Center expects severe weather, nationwide, for the next eight days \u2014 and how likely it is where you are.",
    { ownCard: true },
  );
// Nothing on the page itself is live: the maps load beside it, and the day names follow the
// phone's own date (useDays), so it is only rebuilt when a setting changes.
export const dynamic = "force-static";

export default async function SpcProbability() {
  const [{ disabled, extras, mlSpot }, colors] = await Promise.all([
    getSiteDefaults(),
    getColors(),
  ]);
  const steps = PROB_STEPS.map((st) => ({
    ...st,
    color: pick(colors, `prob:${st.level}`, st.color),
  }));
  const levels = SPC_PALETTES.cat.map((l, i) => ({
    label: l.label,
    color: pick(colors, `spc:cat:${i}`, l.color),
  }));
  const built = gameDate();
  // SSWX Probability sits here too while it's live, unless the owner keeps it to Extras.
  const ml =
    ["on", "page"].includes(stateOf(extras, "ml")) && mlSpot !== "extras";
  return (
    <main className="mx-auto max-w-2xl px-4 pt-4 pb-28">
      <PageHero
        icon={<MapIcon aria-hidden />}
        eyebrow={["SPC", "NOAA"]}
        title="SPC & Probability"
        subtitle="Where the Storm Prediction Center expects severe weather, nationwide, for the next eight days — and how likely it is where you are."
      />
      <FrontDoorCta what="SPC & Probability" />
      {disabled.includes("spc") ? (
        <ModuleOff label="SPC & Probability" />
      ) : (
        <SpcTabs
          steps={steps}
          levels={levels}
          built={built}
          tabs={[
            {
              id: "spc-outlook",
              label: "SPC Outlook",
              icon: <MapIcon aria-hidden />,
              panel: <OutlookView built={built} />,
            },
            {
              id: "spc-prob",
              label: "Probability",
              icon: <Percent aria-hidden />,
              panel: <ProbabilityView built={built} steps={steps} />,
            },
            ...(ml
              ? [
                  {
                    id: "spc-ai",
                    label: "SSWX Probability",
                    icon: <Brain aria-hidden />,
                    panel: <MlOutlook colors={colors} />,
                  },
                ]
              : []),
          ]}
        />
      )}
    </main>
  );
}
