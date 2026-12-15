"use server";

import { headers } from "next/headers";
import { getRealViewer } from "@/lib/auth/viewer";
import { getBilling } from "@/lib/billing/server";
import { stripeOn, checkoutUrl, giftCheckoutUrl } from "@/lib/billing/stripe";
import { cleanGiftCode, getGift } from "@/lib/billing/gifts";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { supabaseServer } from "@/lib/supabase/server";

type Result = { error?: string; url?: string };

async function origin() {
  const h = await headers();
  const host =
    h.get("x-forwarded-host") ?? h.get("host") ?? "weather.sswx.space";
  return `${h.get("x-forwarded-proto") ?? "https"}://${host}`;
}

const line = (v: FormDataEntryValue | null, max: number) =>
  String(v ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);

/** Buys a month or a year of a plan for someone else (W9-11); priced here from the owner's pricing. */
export async function buyGift(_: Result, fd: FormData): Promise<Result> {
  if (!stripeOn()) return { error: "Card payments aren't connected yet." };
  const billing = await getBilling();
  const tier = billing.tiers.find(
    (t) => t.id === fd.get("tier") && t.month > 0,
  );
  const months = fd.get("months") === "12" ? 12 : 1;
  const to = line(fd.get("to"), 120).toLowerCase();
  if (!tier) return { error: "Pick a plan." };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(to))
    return { error: "Add the email it's for." };
  const cents = months === 12 ? tier.year : tier.month;
  if (!cents) return { error: "That plan isn't for sale right now." };
  const viewer = await getRealViewer();
  const email = viewer.signedIn
    ? (await (await supabaseServer()).auth.getUser()).data.user?.email
    : null;
  try {
    const url = await giftCheckoutUrl({
      user: viewer.signedIn ? (viewer.id ?? null) : null,
      email,
      cents,
      name: `${tier.name}, ${months === 12 ? "1 year" : "1 month"}`,
      origin: await origin(),
      meta: {
        tier: tier.id,
        months: String(months),
        to,
        to_name: line(fd.get("toName"), 60),
        from_name: line(fd.get("fromName"), 60),
        message: line(fd.get("message"), 280),
      },
    });
    return { url };
  } catch {
    return { error: "Checkout couldn't start. Try again in a moment." };
  }
}

/**
 * Redeems a gift code for the signed-in member: the gifted plan starts free for its time (no
 * card needed to start). Marked used when the checkout completes (the webhook).
 */
export async function redeemGift(_: Result, fd: FormData): Promise<Result> {
  const viewer = await getRealViewer();
  if (!viewer.signedIn || !viewer.id) return { error: "Sign in first." };
  if (!viewer.name) return { error: "Finish your profile first." };
  const code = cleanGiftCode(String(fd.get("code") ?? ""));
  if (!code) return { error: "That doesn't look like a gift code." };
  const gift = await getGift(code).catch(() => null);
  if (!gift) return { error: "That gift code wasn't found." };
  if (gift.redeemedBy && gift.redeemedBy !== viewer.id)
    return { error: "That gift has already been used." };
  if (!stripeOn()) return { error: "Card payments aren't connected yet." };
  const db = supabaseAdmin();
  const { data: had } = await db
    .from("subscriptions")
    .select("status, stripe_customer, stripe_subscription")
    .eq("user_id", viewer.id)
    .maybeSingle();
  if (had?.stripe_subscription && had.status === "active")
    return {
      error:
        "You already have a paid plan. Ask the team to add the gift to it, or use it on another account.",
    };
  const billing = await getBilling();
  const tier = billing.tiers.find((t) => t.id === gift.tier);
  if (!tier) return { error: "That plan isn't offered any more." };
  const cycle = gift.months === 12 ? "year" : "month";
  const regular = cycle === "year" ? tier.year : tier.month;
  const { error } = await db.rpc("save_plan", {
    p_user: viewer.id,
    p_tier: tier.id,
    p_cycle: cycle,
    p_pages: [],
    p_addons: [],
    p_regular: regular,
    p_first: [0],
    p_promo: "gift",
    p_coupon: null,
  });
  if (error) return { error: "The gift couldn't be saved. Try again." };
  const email = (await (await supabaseServer()).auth.getUser()).data.user
    ?.email;
  try {
    const url = await checkoutUrl({
      user: viewer.id,
      email,
      customer: had?.stripe_customer,
      name: `${tier.name} (gift)`,
      cycle,
      regular,
      first: [0],
      origin: await origin(),
      giftMonths: gift.months,
      meta: { gift: code },
    });
    return { url };
  } catch {
    return { error: "The gift couldn't start. Try again in a moment." };
  }
}
