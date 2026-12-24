"use server";

import { revalidatePath, updateTag } from "next/cache";
import { requireAdmin } from "@/lib/auth/admin-guard";
import {
  cleanPk,
  PAY_KEY,
  paySheet,
  type PaySheet,
} from "@/lib/billing/checkout";
import { cleanBilling } from "@/lib/billing/plans";
import { BILLING_TAG, SELLABLE_SLUGS } from "@/lib/billing/server";
import { registerWallets, stripeOn } from "@/lib/billing/stripe";
import { supabaseAdmin } from "@/lib/supabase/admin";

export type PriceState = { error?: string; ok?: string } | null;

/** Saves tier prices and pages, add-on prices and promotions (validated against the defaults). */
export async function saveBilling(json: string): Promise<PriceState> {
  const { supabase } = await requireAdmin("billing");
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return { error: "The pricing couldn't be read. Reload and try again." };
  }
  const value = cleanBilling(raw, new Set(SELLABLE_SLUGS));
  const { data, error } = await supabase
    .from("app_config")
    .update({ value, updated_at: new Date().toISOString() })
    .eq("key", "billing")
    .select("key");
  if (error || !data?.length)
    return { error: "Pricing couldn't be saved. Try again." };
  await supabase.rpc("log_admin", {
    p_action: "set_pricing",
    p_target: "pricing",
    p_detail: {},
  });
  updateTag(BILLING_TAG);
  return { ok: "Saved. The signup page shows these prices now." };
}

const TIERS = ["free", "basic", "chasers", "advanced", "vip"];

export async function saveCoupon(
  _: PriceState,
  fd: FormData,
): Promise<PriceState> {
  const { supabase } = await requireAdmin("billing");
  const s = (k: string) => String(fd.get(k) ?? "").trim();
  const code = s("code").toUpperCase();
  const kind = s("kind") === "fixed" ? "fixed" : "percent";
  const amount =
    kind === "fixed"
      ? Math.round(Number(s("amount")) * 100)
      : Math.round(Number(s("amount")));
  const max = s("max") ? Math.round(Number(s("max"))) : null;
  if (!/^[A-Z0-9-]{3,24}$/.test(code))
    return { error: "Codes are 3–24 letters, numbers or dashes." };
  if (!(amount > 0) || (kind === "percent" && amount > 100))
    return {
      error:
        kind === "percent"
          ? "Enter 1–100 percent."
          : "Enter an amount in dollars.",
    };
  if (max !== null && !(max > 0))
    return { error: "Max uses must be a positive number." };
  const tiers = fd
    .getAll("tiers")
    .map(String)
    .filter((t) => TIERS.includes(t));
  const date = (k: string) => (/^\d{4}-\d{2}-\d{2}$/.test(s(k)) ? s(k) : null);
  const { error } = await supabase.from("coupons").upsert({
    code,
    kind,
    amount,
    tiers,
    starts: date("starts"),
    ends: date("ends"),
    max_uses: max,
    note: s("note").slice(0, 120) || null,
    active: true,
  });
  if (error) return { error: "The code couldn't be saved. Try again." };
  await supabase.rpc("log_admin", {
    p_action: "save_coupon",
    p_target: code,
    p_detail: { kind, amount },
  });
  revalidatePath("/admin/pricing");
  return { ok: `${code} saved.` };
}

export async function setCoupon(fd: FormData) {
  const { supabase } = await requireAdmin("billing");
  const code = String(fd.get("code") ?? "");
  const on = fd.get("on") === "1";
  await supabase.from("coupons").update({ active: on }).eq("code", code);
  await supabase.rpc("log_admin", {
    p_action: on ? "coupon_on" : "coupon_off",
    p_target: code,
  });
  revalidatePath("/admin/pricing");
}

/** The plan-locks switch. It only turns on once card payments work, so a lock can be bought. */
export async function setPlanLocks(on: boolean): Promise<PriceState> {
  const { supabase } = await requireAdmin("billing");
  if (on && !process.env.STRIPE_SECRET_KEY)
    return {
      error:
        "Connect card payments first (STRIPE_SECRET_KEY in Vercel), so members can buy what a lock asks for.",
    };
  const { data, error } = await supabase
    .from("app_config")
    .update({ value: { on }, updated_at: new Date().toISOString() })
    .eq("key", "plan_locks")
    .select("key");
  if (error || !data?.length)
    return { error: "The switch couldn't be saved. Try again." };
  await supabase.rpc("log_admin", {
    p_action: "set_plan_locks",
    p_target: "pricing",
    p_detail: { on },
  });
  revalidatePath("/admin/pricing");
  return {
    ok: on
      ? "Plan locks are on. Members see the pages their plan opens."
      : "Plan locks are off. Every page is open to every member.",
  };
}

/** Post-launch A4: approve or decline a spotter / first-responder discount request. */
export async function reviewResponder(fd: FormData) {
  const { supabase } = await requireAdmin("billing");
  const user = String(fd.get("user") ?? "");
  const status = fd.get("status") === "approved" ? "approved" : "declined";
  const { getResponders, saveResponders } = await import("@/lib/billing/perks");
  const r = await getResponders();
  const it = r.list.find((x) => x.user === user);
  if (!it) return;
  it.status = status;
  await saveResponders(r.list);
  const { supabaseAdmin } = await import("@/lib/supabase/admin");
  await supabaseAdmin()
    .from("notifications")
    .insert({
      user_id: user,
      level: "info",
      title:
        status === "approved"
          ? "Your responder discount is approved"
          : "About your responder discount",
      body:
        status === "approved"
          ? "Thank you for what you do. The discount is applied when you check out on Plans & Pricing."
          : "We couldn't confirm it from the photo. Reply through Contact Us if you'd like to try again.",
    });
  await supabase.rpc("log_admin", {
    p_action: `responder_${status}`,
    p_target: user,
    p_detail: {},
  });
  revalidatePath("/admin/pricing");
}

const keep = async (value: PaySheet) => {
  const { error } = await supabaseAdmin()
    .from("app_config")
    .upsert({ key: PAY_KEY, value, updated_at: new Date().toISOString() });
  revalidatePath("/admin/pricing");
  return !error;
};

/** Admin → Pricing → Pay inside the site: saves (or, left empty, removes) the publishable key. */
export async function savePayKey(raw: string): Promise<PriceState> {
  const { supabase } = await requireAdmin("billing");
  const typed = String(raw ?? "").trim();
  if (/^(sk|rk)_/.test(typed))
    return {
      error:
        "That's a secret key. Never paste it anywhere: this box needs the publishable one, which starts with pk_live_.",
    };
  const pk = cleanPk(typed);
  if (typed && !pk)
    return { error: "A publishable key starts with pk_live_ or pk_test_." };
  const secret = process.env.STRIPE_SECRET_KEY ?? "";
  // Both keys carry their mode and, on newer accounts, the account itself, so a mismatch is caught
  // here and not by a member at checkout.
  const [, mode, who] = /^[a-z]+_(live|test)_(\w+)/.exec(pk) ?? [];
  const [, mode2, who2] = /^[a-z]+_(live|test)_(\w+)/.exec(secret) ?? [];
  if (pk && mode2 && mode !== mode2)
    return {
      error: `The site takes ${mode2} payments, so it needs the key that starts with pk_${mode2}_.`,
    };
  if (
    pk &&
    who.startsWith("51") &&
    who2?.startsWith("51") &&
    who.slice(0, 16) !== who2.slice(0, 16)
  )
    return {
      error: "That key is from a different Stripe account than this site uses.",
    };
  if (!(await keep({ ...(await paySheet()), pk: pk || undefined })))
    return { error: "It couldn't be saved. Try again." };
  await supabase.rpc("log_admin", {
    p_action: "set_pay_sheet",
    p_target: "pricing",
    p_detail: { on: Boolean(pk) },
  });
  return {
    ok: pk
      ? "Saved. Members now pay in a sheet on this site."
      : "Removed. Members pay on Stripe's own page again.",
  };
}

const HOME = "weather.sswx.space";

/** Admin → Pricing → Turn on Apple Pay: tells Stripe this address may show it. */
export async function turnOnWallets(): Promise<
  PriceState & { wallets?: PaySheet["wallets"] }
> {
  await requireAdmin("billing");
  if (!stripeOn())
    return {
      error:
        "Card payments aren't connected yet, so there's no Apple Pay to turn on.",
    };
  try {
    const d = await registerWallets(HOME);
    const wallets = {
      domain: HOME,
      apple: d.apple_pay?.status ?? "inactive",
      google: d.google_pay?.status ?? "inactive",
      at: new Date().toISOString(),
    };
    await keep({ ...(await paySheet()), wallets });
    return wallets.apple === "active"
      ? { ok: "Apple Pay is on for this site.", wallets }
      : {
          error:
            d.apple_pay?.status_details?.error_message ??
            "Stripe has the address but hasn't turned Apple Pay on for it yet. Try again in a few minutes.",
          wallets,
        };
  } catch (e) {
    return { error: `Stripe said: ${(e as Error).message}` };
  }
}
