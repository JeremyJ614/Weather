import type { Metadata } from "next";
import { seoMeta } from "@/lib/seo/copy";
import { anonRpc } from "@/lib/supabase/anon";
import { stripeOn } from "@/lib/billing/stripe";
import { DonateView, type Gift } from "@/features/donate/DonateView";
import { TAGGED } from "@/lib/cacheTimes";

export const generateMetadata = (): Promise<Metadata> =>
  seoMeta(
    "/donate",
    "Donate",
    "Support StormSync Weather with a one-time or monthly gift of any amount.",
  );

// The same page for everyone, served from the CDN and refreshed when a gift arrives
// (recordDonation). The "thanks" banner after a gift reads ?thanks=1 in the browser.

/** Donations (Fix-It List #16): give any amount, once or monthly, through Stripe. */
export default async function Donate() {
  const [totals, wall] = await Promise.all([
    anonRpc<{ total_cents: number; gifts: number; donors: number }[]>(
      "donation_totals",
      {},
      { revalidate: TAGGED, tags: ["donations"] },
    ),
    anonRpc<Gift[]>(
      "donation_wall",
      { p_limit: 24 },
      { revalidate: TAGGED, tags: ["donations"] },
    ),
  ]);
  const t = totals?.[0];
  return (
    <DonateView
      open={stripeOn()}
      totals={{
        cents: Number(t?.total_cents ?? 0),
        gifts: Number(t?.gifts ?? 0),
        donors: Number(t?.donors ?? 0),
      }}
      wall={wall ?? []}
    />
  );
}
