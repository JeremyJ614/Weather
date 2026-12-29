import type { Metadata } from "next";
import { seoMeta } from "@/lib/seo/copy";
import { getRealViewer } from "@/lib/auth/viewer";
import {
  activePromos,
  cheapestTier,
  DAY_PASS,
  perkOn,
  RESPONDER_PCT,
  TRIAL_DAYS,
  type Billing,
} from "@/lib/billing/plans";
import {
  getFounders,
  getPass,
  getResponders,
  getTrials,
} from "@/lib/billing/perks";
import { Perks, type PerksData } from "./Perks";
import {
  SELLABLE,
  SELLABLE_SLUGS,
  getBilling,
  getClaims,
  sellableNow,
  today,
} from "@/lib/billing/server";
import { getSiteDefaults } from "@/lib/settings";
import { stripeOn } from "@/lib/billing/stripe";
import { supabaseServer } from "@/lib/supabase/server";
import { JoinView } from "./JoinView";
import { JoinFlow, type FlowTier } from "./JoinFlow";
import { tierPages } from "@/lib/billing/plans";

export const generateMetadata = (): Promise<Metadata> =>
  seoMeta("/join", "Join", "Pick a plan, build your own, or start free.");

export default async function Join({
  searchParams,
}: {
  searchParams: Promise<{
    locked?: string;
    paid?: string;
    canceled?: string;
    pass?: string;
    trial?: string;
    flow?: string;
    tier?: string;
    cycle?: string;
    all?: string;
    code?: string;
    offer?: string;
    resume?: string;
  }>;
}) {
  const sp = await searchParams;
  const lockedSlug = sp.locked;
  const [billing, claims, viewer, { extras }] = await Promise.all([
    getBilling(),
    getClaims(),
    getRealViewer(),
    getSiteDefaults(),
  ]);
  let current = null;
  let billingOpen = false;
  if (viewer.signedIn && viewer.id) {
    const { data } = await (
      await supabaseServer()
    )
      .from("subscriptions")
      .select(
        "tier, cycle, pages, addons, status, stripe_customer, stripe_subscription",
      )
      .eq("user_id", viewer.id)
      .maybeSingle();
    if (data) {
      // Stripe's ids stay on the server.
      const { stripe_customer, stripe_subscription, ...plan } = data;
      // A renewal that didn't go through leaves the plan waiting for payment: the member
      // still needs billing, to update the card (Fix list #44, 3rd round).
      const unpaid =
        plan.status === "awaiting_payment" && !!stripe_subscription;
      current = { ...plan, unpaid };
      billingOpen =
        stripeOn() && !!stripe_customer && (plan.status === "active" || unpaid);
    }
  }
  const lockedPage = SELLABLE.find((p) => p.slug === lockedSlug);
  const perks = await perksFor(
    billing,
    viewer.id ?? null,
    current?.status ?? null,
  );
  perks.justBought = sp.pass === "1";
  const promos = activePromos(billing, claims, today());
  const member = Boolean(viewer.signedIn && viewer.name);
  // A member with a running plan manages it on the full page, and so does one whose renewal
  // didn't go through; everyone else gets the four step flow (W9-1), with the full page under
  // "Compare every plan".
  const managing =
    (current?.status === "active" || Boolean(current?.unpaid)) && !sp.paid;
  const view = (
    <JoinView
      billing={billing}
      claims={claims}
      today={today()}
      pages={sellableNow(extras).map(({ slug, label, icon, phase }) => ({
        slug,
        label,
        icon,
        phase,
      }))}
      signedIn={viewer.signedIn}
      hasProfile={Boolean(viewer.name)}
      current={current}
      notice={sp.paid ? "paid" : sp.canceled ? "canceled" : null}
      billingOpen={billingOpen}
      perks={managing ? <Perks d={perks} promos={promos} /> : null}
      locked={
        lockedPage
          ? {
              label: lockedPage.label,
              tier:
                cheapestTier(billing, lockedPage.slug, SELLABLE_SLUGS)?.name ??
                null,
            }
          : null
      }
    />
  );
  if (managing) return view;
  const lockedTier = lockedPage
    ? cheapestTier(billing, lockedPage.slug, SELLABLE_SLUGS)
    : null;
  const trying = sp.trial === "start" && Boolean(perks.trial?.eligible);
  return (
    <JoinFlow
      tiers={flowTiers(billing)}
      signedIn={viewer.signedIn}
      hasProfile={Boolean(viewer.name)}
      billing={billing}
      claims={claims}
      today={today()}
      sellable={SELLABLE_SLUGS}
      perks={perks}
      promos={promos}
      start={{
        step:
          sp.paid || (sp.flow === "free" && member)
            ? 3
            : sp.flow === "pay" || trying
              ? 2
              : lockedTier
                ? 1
                : 0,
        tier: trying ? "vip" : (sp.tier ?? lockedTier?.id ?? null),
        cycle: sp.cycle === "month" || trying ? "month" : "year",
        // Back from making an account for a plan built in the full builder, or from Stripe's page.
        all: sp.all === "1" || Boolean(sp.canceled) || Boolean(sp.resume),
        code: /^[A-Za-z0-9-]{3,24}$/.test(sp.code ?? "") ? sp.code! : "",
        offer: sp.offer ?? null,
        pass: sp.pass === "buy",
        paid: Boolean(sp.paid),
      }}
      note={
        lockedPage
          ? `${lockedPage.label} comes with ${lockedTier?.name ?? "a plan"} and up.`
          : null
      }
      full={view}
    />
  );
}

/** Each plan for the flow, with three things it adds over the plan below it. */
function flowTiers(billing: Billing): FlowTier[] {
  const label = new Map(SELLABLE.map((p) => [p.slug, p.label]));
  const sorted = [...billing.tiers].sort((a, b) => a.month - b.month);
  return sorted.map((t, i) => {
    const mine = tierPages(billing, t.id, SELLABLE_SLUGS);
    const below = i
      ? tierPages(billing, sorted[i - 1].id, SELLABLE_SLUGS)
      : new Set<string>();
    const adds = [...mine].filter((x) => !below.has(x));
    return {
      id: t.id,
      name: t.name,
      tagline: t.tagline,
      month: t.month,
      year: t.year,
      outcomes: [
        ...(i > 1 ? [`Everything in ${sorted[i - 1].name}`] : []),
        ...adds.map((x) => label.get(x)).filter((x): x is string => !!x),
      ].slice(0, 3),
    };
  });
}

/** What each post-launch offer shows this viewer (only the ones switched on). */
async function perksFor(
  billing: Billing,
  user: string | null,
  status: string | null,
): Promise<PerksData> {
  const day = today();
  const on = (k: "founder" | "trial" | "daypass" | "responder") =>
    perkOn(billing, k, day);
  const [founders, trials, pass, responders] = await Promise.all([
    on("founder") ? getFounders().catch(() => ({ ids: [] as string[] })) : null,
    on("trial") && user
      ? getTrials().catch(() => ({ ids: [] as string[] }))
      : null,
    on("daypass") && user ? getPass(user).catch(() => null) : null,
    on("responder") && user
      ? getResponders().catch(() => ({ list: [] }))
      : null,
  ]);
  const of = billing.promos.find((p) => p.kind === "founder")?.firstN ?? 100;
  const vip = billing.tiers.find((t) => t.id === "vip");
  const mine = responders?.list.find((r) => r.user === user);
  return {
    signedIn: Boolean(user),
    founder: founders
      ? { left: Math.max(0, of - founders.ids.length), of }
      : null,
    trial:
      on("trial") && vip?.month
        ? {
            eligible:
              !user || (status !== "active" && !trials?.ids.includes(user)),
            days: TRIAL_DAYS,
            price: vip.month,
          }
        : null,
    dayPass: on("daypass")
      ? {
          price: DAY_PASS.cents,
          hours: DAY_PASS.hours,
          until: pass?.until ?? null,
          active: Boolean(pass && pass.until > Date.now()),
          credit:
            pass &&
            !pass.used &&
            pass.until < Date.now() &&
            Date.now() - pass.until < 7 * 864e5
              ? pass.credit
              : 0,
        }
      : null,
    responder: on("responder")
      ? { pct: RESPONDER_PCT, status: mine?.status ?? "none" }
      : null,
    justBought: false,
  };
}
