import type { Metadata } from "next";
import { seoMeta } from "@/lib/seo/copy";
import { HeartHandshake } from "lucide-react";
import { PageHero } from "@/components/ui/PageHero";
import { anonSelect } from "@/lib/supabase/anon";
import { ORG_COLUMNS, type Org } from "@/lib/disaster/data";
import { Directory } from "@/features/disaster/Directory";
import { getSiteDefaults } from "@/lib/settings";
import { getColors } from "@/lib/colors/server";
import { pick } from "@/lib/colors/pick";
import { SHELTER_COLORS } from "@/lib/disaster/style";
import { TAGGED } from "@/lib/cacheTimes";

export const generateMetadata = (): Promise<Metadata> =>
  seoMeta(
    "/disaster-response",
    "Disaster Response",
    "Groups that help after storms, how to give to them or help with them, and storm shelters near you.",
  );

/**
 * Disaster Response (Phase 61, open to guests): organizations that help after storms and a
 * form to list an organization. Sign-ups wait in admin → Contact inbox until approved.
 */

export default async function DisasterResponse() {
  const [orgs, { disabled }, colors] = await Promise.all([
    anonSelect<Org[]>(
      "disaster_orgs",
      `select=${ORG_COLUMNS.replace(/\s/g, "")}&status=eq.approved&order=sort,name`,
      { revalidate: TAGGED, tags: ["disaster-orgs"] },
    ),
    getSiteDefaults(),
    getColors(),
  ]);
  return (
    <main className="mx-auto max-w-2xl px-4 pt-4 pb-28">
      <PageHero
        icon={<HeartHandshake aria-hidden />}
        eyebrow={["Community"]}
        title="Disaster Response"
        subtitle="Groups that help after storms, how to give to them or help with them, and storm shelters near you."
      />
      <Directory
        orgs={orgs ?? []}
        shelters={
          disabled.includes("shelters")
            ? null
            : (Object.fromEntries(
                SHELTER_COLORS.map((c) => [
                  c.key,
                  pick(colors, `shelter:${c.key}`, c.color),
                ]),
              ) as { open: string; registered: string })
        }
      />
    </main>
  );
}
