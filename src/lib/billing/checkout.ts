import "server-only";
import { supabaseAdmin } from "@/lib/supabase/admin";

/**
 * Paying inside the site (upgrade 8.4, owner's pick zzw4:8). Stripe's checkout sheet needs the
 * account's publishable key, which is public by design: the browser is meant to see it. The owner
 * pastes it in Admin → Pricing, so turning the sheet on needs no Vercel setting and no release;
 * STRIPE_PUBLISHABLE_KEY still works when nothing is saved there.
 */
export const PAY_KEY = "pay_sheet";
export type PaySheet = {
  /** Stripe's publishable key (pk_live_… or pk_test_…). */
  pk?: string;
  /** The address registered with Stripe for Apple Pay and Google Pay, and what Stripe said. */
  wallets?: { domain: string; apple: string; google: string; at: string };
};

/** Only a publishable key passes; a secret one (sk_, rk_) can never be saved by mistake. */
export const cleanPk = (v: unknown) =>
  typeof v === "string" && /^pk_(live|test)_[A-Za-z0-9]{16,250}$/.test(v.trim())
    ? v.trim()
    : "";

/** What is saved, read fresh: checkout runs a few times a day, so this costs nothing. */
export async function paySheet(): Promise<PaySheet> {
  try {
    const { data } = await supabaseAdmin()
      .from("app_config")
      .select("value")
      .eq("key", PAY_KEY)
      .maybeSingle();
    return (data?.value as PaySheet | null) ?? {};
  } catch {
    return {};
  }
}

/** The key the checkout sheet opens with, or "" when members go to Stripe's own page instead. */
export async function publishableKey() {
  return (
    cleanPk((await paySheet()).pk) ||
    cleanPk(process.env.STRIPE_PUBLISHABLE_KEY)
  );
}
