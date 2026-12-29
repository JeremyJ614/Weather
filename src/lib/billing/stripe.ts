import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import type { Raw } from "./books";

/** Card payments are on once the owner adds STRIPE_SECRET_KEY (Vercel, server-only). */
export const stripeOn = () => Boolean(process.env.STRIPE_SECRET_KEY);

/** Stripe's form encoding: nested objects and arrays as a[b][0][c]. */
export function form(
  o: Record<string, unknown>,
  prefix = "",
  out = new URLSearchParams(),
) {
  for (const [k, v] of Object.entries(o)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (typeof v === "object") form(v as Record<string, unknown>, key, out);
    else out.append(key, String(v));
  }
  return out;
}

async function stripe<T>(
  path: string,
  body: Record<string, unknown>,
  /** The same key twice does the work once, so an event sent again changes nothing. */
  once?: string,
) {
  const r = await fetch(`https://api.stripe.com/v1/${path}`, {
    method: "POST",
    headers: {
      ...(once ? { "Idempotency-Key": once } : {}),
      Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: form(body),
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
  });
  const j = (await r.json().catch(() => ({}))) as T & {
    error?: { message?: string };
  };
  if (!r.ok) throw new Error(j.error?.message ?? `Stripe ${r.status}`);
  return j as T;
}

type Listed = { id: string };
/** A Stripe list read to its end, or to `pages` hundreds. */
async function listAll<T extends Listed>(
  path: string,
  query: Record<string, unknown>,
  pages: number,
): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < pages; i++) {
    const q = form({ ...query, limit: 100, starting_after: out.at(-1)?.id });
    const r = await fetch(`https://api.stripe.com/v1/${path}?${q}`, {
      headers: { Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}` },
      cache: "no-store",
      signal: AbortSignal.timeout(12000),
    });
    if (!r.ok) throw new Error(`Stripe ${r.status}`);
    const j = (await r.json()) as { data?: T[]; has_more?: boolean };
    out.push(...(j.data ?? []));
    if (!j.has_more || !j.data?.length) break;
  }
  return out;
}

type Meta = { metadata?: Record<string, string> | null } | null;
/**
 * A year of payments and every supporter there has been, for the Money room (upgrade 11.2). Asked
 * only when that page is opened.
 */
export async function readBooks(since: number): Promise<Omit<Raw, "gifts">> {
  const from = Math.floor(since / 1000);
  const [moves, paid, subs] = await Promise.all([
    listAll<{
      id: string;
      created: number;
      type: string;
      amount: number;
      fee: number;
    }>("balance_transactions", { created: { gte: from } }, 20),
    listAll<{
      id: string;
      created: number;
      amount_paid: number;
      status_transitions?: { paid_at?: number | null };
      subscription_details?: Meta;
      parent?: { subscription_details?: Meta } | null;
    }>("invoices", { status: "paid", created: { gte: from } }, 20),
    listAll<{
      id: string;
      status: string;
      created: number;
      start_date?: number;
      ended_at: number | null;
      canceled_at: number | null;
      current_period_end?: number;
      metadata?: Record<string, string> | null;
      discount?: { coupon?: { percent_off?: number | null } | null } | null;
      items?: {
        data?: {
          quantity?: number;
          current_period_end?: number;
          price?: {
            unit_amount?: number | null;
            recurring?: { interval?: string; interval_count?: number } | null;
          };
        }[];
      };
    }>("subscriptions", { status: "all" }, 10),
  ]);
  const MOVES = new Set(["charge", "payment", "refund", "payment_refund"]);
  const isGift = (m?: Meta) => m?.metadata?.kind === "donation";
  return {
    moves: moves
      .filter((m) => MOVES.has(m.type))
      .map((m) => ({ at: m.created * 1000, cents: m.amount, fee: m.fee })),
    paid: paid
      .filter((i) => i.amount_paid > 0)
      .map((i) => ({
        at: (i.status_transitions?.paid_at ?? i.created) * 1000,
        cents: i.amount_paid,
        gift:
          isGift(i.subscription_details) ||
          isGift(i.parent?.subscription_details),
      })),
    subs: subs
      // One that was never paid for was never a supporter.
      .filter((x) => !/^incomplete/.test(x.status))
      .map((x) => {
        const item = x.items?.data?.[0];
        const every = item?.price?.recurring?.interval === "year";
        const off = x.discount?.coupon?.percent_off ?? 0;
        const ends = x.ended_at ?? x.canceled_at;
        const renews = x.current_period_end ?? item?.current_period_end;
        return {
          from: (x.start_date ?? x.created) * 1000,
          to: ends ? ends * 1000 : null,
          live: ["active", "trialing", "past_due"].includes(x.status),
          cents: Math.round(
            ((item?.price?.unit_amount ?? 0) *
              (item?.quantity ?? 1) *
              (100 - off)) /
              100,
          ),
          every: every ? ("year" as const) : ("month" as const),
          gift: x.metadata?.kind === "donation",
          renews: renews ? renews * 1000 : null,
          user: x.metadata?.user_id || undefined,
        };
      }),
  };
}

export type Charge = {
  id: string;
  at: string;
  cents: number;
  back: number;
  currency: string;
  what: string;
  ok: boolean;
  why: string | null;
  how: string | null;
  url: string | null;
};

/** A customer's last 40 card payments, newest first (admin → a member's timeline). */
export async function chargesOf(customer: string): Promise<Charge[]> {
  const r = await fetch(
    `https://api.stripe.com/v1/charges?limit=40&customer=${encodeURIComponent(customer)}`,
    {
      headers: { Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}` },
      cache: "no-store",
      signal: AbortSignal.timeout(12000),
    },
  );
  if (!r.ok) throw new Error(`Stripe ${r.status}`);
  const j = (await r.json()) as {
    data?: {
      id: string;
      created: number;
      amount: number;
      amount_refunded: number;
      currency: string;
      description: string | null;
      status: string;
      failure_message: string | null;
      receipt_url: string | null;
      payment_method_details?: {
        card?: { brand?: string; last4?: string } | null;
      } | null;
    }[];
  };
  return (j.data ?? []).map((c) => {
    const card = c.payment_method_details?.card;
    return {
      id: c.id,
      at: new Date(c.created * 1000).toISOString(),
      cents: c.amount,
      back: c.amount_refunded,
      currency: c.currency,
      what: c.description ?? "Card payment",
      ok: c.status === "succeeded",
      why: c.failure_message,
      how: card?.last4 ? `${card.brand ?? "card"} ending ${card.last4}` : null,
      url: c.receipt_url,
    };
  });
}

/** GET or POST to Stripe's payment method domains (Apple Pay and Google Pay on our own pages). */
type WalletDomain = {
  id: string;
  enabled?: boolean;
  apple_pay?: WalletStatus;
  google_pay?: WalletStatus;
};
type WalletStatus = {
  status?: string;
  status_details?: { error_message?: string };
};

/**
 * Registers a web address with Stripe so Apple Pay and Google Pay can show in the checkout sheet
 * there. Safe to run again: an address already on the list is checked once more instead.
 */
export async function registerWallets(domain: string): Promise<WalletDomain> {
  const r = await fetch(
    `https://api.stripe.com/v1/payment_method_domains?domain_name=${encodeURIComponent(domain)}`,
    {
      headers: { Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}` },
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    },
  );
  const j = (await r.json().catch(() => ({}))) as {
    data?: WalletDomain[];
    error?: { message?: string };
  };
  if (!r.ok) throw new Error(j.error?.message ?? `Stripe ${r.status}`);
  let d =
    j.data?.[0] ??
    (await stripe<WalletDomain>("payment_method_domains", {
      domain_name: domain,
    }));
  if (d.enabled === false)
    d = await stripe<WalletDomain>(`payment_method_domains/${d.id}`, {
      enabled: true,
    });
  if (d.apple_pay?.status !== "active")
    d = await stripe<WalletDomain>(
      `payment_method_domains/${d.id}/validate`,
      {},
    );
  return d;
}

/** A webhook's Stripe-Signature header: HMAC-SHA256 of "t.payload", within 5 minutes. */
export function verifySignature(
  payload: string,
  header: string | null,
  secret: string,
  now = Date.now(),
) {
  if (!header) return false;
  const parts = header.split(",").map((p) => p.split("=") as [string, string]);
  const t = Number(parts.find(([k]) => k === "t")?.[1]);
  const sigs = parts.filter(([k]) => k === "v1").map(([, v]) => v ?? "");
  if (!t || !sigs.length || Math.abs(now / 1000 - t) > 300) return false;
  const want = createHmac("sha256", secret)
    .update(`${t}.${payload}`)
    .digest("hex");
  return sigs.some(
    (s) =>
      s.length === want.length &&
      timingSafeEqual(Buffer.from(s), Buffer.from(want)),
  );
}

/** Stripe's subscription states, in ours. */
export function planStatus(stripeStatus: string) {
  if (stripeStatus === "active" || stripeStatus === "trialing") return "active";
  if (stripeStatus === "canceled" || stripeStatus === "incomplete_expired")
    return "canceled";
  return "awaiting_payment";
}

/**
 * A subscription Checkout for a plan priced on our server. A lower first price (a launch
 * promotion or a code) becomes a single-use Stripe coupon for that many periods.
 */
export async function checkoutUrl(o: {
  user: string;
  email?: string | null;
  customer?: string | null;
  name: string;
  cycle: "month" | "year";
  regular: number;
  first: number[];
  origin: string;
  /** Free days before the first charge (the 7-day VIP trial). */
  trialDays?: number;
  /** Percent off for as long as the plan runs (approved spotters and first responders). */
  forever?: number;
  /** Extra notes Stripe hands back with the finished checkout (the Academy VIP code). */
  meta?: Record<string, string>;
  /**
   * Embedded Checkout (W9-5): the session is shown in a sheet on the site, wallets first
   * (W9-9), and comes back to `/join?paid=1`. checkoutUrl then returns "secret:<client secret>".
   */
  embedded?: boolean;
  /** Where Embedded Checkout comes back to (a locked page unlocked in place, W9-2). */
  back?: string;
  /** A redeemed gift (W9-11): this many months free, and no card needed to start. */
  giftMonths?: number;
}) {
  if (o.giftMonths)
    return checkoutWith(
      o,
      o.cycle === "year"
        ? { percent_off: 100, duration: "once" }
        : {
            percent_off: 100,
            duration: "repeating",
            duration_in_months: o.giftMonths,
          },
    );
  const firstPrice = o.first[0] ?? o.regular;
  const off = o.regular - firstPrice;
  if (o.forever) {
    // A lasting discount replaces the first-period price (the member gets the better deal).
    const lasting = Math.round((o.regular * o.forever) / 100);
    if (lasting >= off)
      return checkoutWith(o, { percent_off: o.forever, duration: "forever" });
  }
  const repeat =
    o.cycle === "month" &&
    o.first.length > 1 &&
    o.first.every((c) => c === firstPrice);
  return checkoutWith(
    { ...o, later: repeat ? [] : laterOff(o) },
    off > 0
      ? {
          amount_off: off,
          currency: "usd",
          duration: repeat ? "repeating" : "once",
          ...(repeat ? { duration_in_months: o.first.length } : {}),
        }
      : null,
  );
}

/**
 * What comes off month 2, 3… when a promotion's months differ ("Month 1 free, month 2 half
 * off"). Checkout takes one discount, so these ride along on the subscription and `nextPrice`
 * puts each on as the month before it is paid.
 */
export const laterOff = (o: {
  cycle: "month" | "year";
  regular: number;
  first: number[];
}) =>
  o.cycle === "month"
    ? o.first.slice(1).map((c) => Math.max(0, o.regular - c))
    : [];

/** Takes the next month's promised discount off a plan. `list` is the subscription's `later`. */
export async function nextPrice(sub: string, list: string, invoice: string) {
  const offs = list.split(",").map(Number);
  if (!/^sub_\w+$/.test(sub) || !offs.length || !offs.every(Number.isFinite))
    return;
  const [off, ...rest] = offs;
  const id = `sswx-next-${invoice}`;
  if (off > 0)
    await stripe(
      "coupons",
      {
        id,
        amount_off: off,
        currency: "usd",
        duration: "once",
        max_redemptions: 1,
        name: "StormSync next month's price",
      },
      `${id}-coupon`,
    ).catch((e: Error) => {
      if (!/already exists/i.test(e.message)) throw e;
    });
  await stripe(
    `subscriptions/${sub}`,
    {
      metadata: { later: rest.join(",") || "done" },
      ...(off > 0 ? { discounts: [{ coupon: id }] } : {}),
    },
    `${id}-plan`,
  ).catch((e: Error) => {
    // Already on the plan from an earlier delivery of the same event.
    if (!/redeem|redemption/i.test(e.message)) throw e;
  });
}

async function checkoutWith(
  o: Parameters<typeof checkoutUrl>[0] & { later?: number[] },
  couponSpec: Record<string, unknown> | null,
) {
  const coupon = couponSpec
    ? await stripe<{ id: string }>("coupons", {
        ...couponSpec,
        max_redemptions: 1,
        name: o.giftMonths
          ? "StormSync gift"
          : couponSpec.percent_off
            ? "StormSync responder discount"
            : "StormSync first-period price",
      })
    : null;
  const session = await stripe<{ url?: string; client_secret?: string }>(
    "checkout/sessions",
    {
      mode: "subscription",
      client_reference_id: o.user,
      ...(o.customer
        ? { customer: o.customer }
        : o.email
          ? { customer_email: o.email }
          : {}),
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: "usd",
            unit_amount: o.regular,
            recurring: { interval: o.cycle },
            product_data: { name: `StormSync Weather · ${o.name}` },
          },
        },
      ],
      ...(coupon ? { discounts: [{ coupon: coupon.id }] } : {}),
      metadata: {
        user_id: o.user,
        ...(o.trialDays ? { trial: "1" } : {}),
        ...(o.meta ?? {}),
      },
      subscription_data: {
        metadata: {
          user_id: o.user,
          ...(o.later?.some((c) => c > 0) ? { later: o.later.join(",") } : {}),
        },
        ...(o.trialDays ? { trial_period_days: o.trialDays } : {}),
      },
      ...(o.embedded
        ? {
            ui_mode: "embedded",
            return_url: o.back
              ? `${o.origin}${o.back}?unlocked=1`
              : `${o.origin}/join?paid=1&session={CHECKOUT_SESSION_ID}`,
          }
        : {
            success_url: `${o.origin}/join?paid=1`,
            cancel_url: `${o.origin}/join?canceled=1`,
          }),
    },
  );
  if (o.embedded && session.client_secret)
    return `secret:${session.client_secret}`;
  return session.url ?? "";
}

/** Buying a gift (W9-11): one payment; the webhook makes and emails the code. */
export async function giftCheckoutUrl(o: {
  user: string | null;
  email?: string | null;
  cents: number;
  name: string;
  origin: string;
  meta: Record<string, string>;
}) {
  const session = await stripe<{ url: string }>("checkout/sessions", {
    mode: "payment",
    ...(o.user ? { client_reference_id: o.user } : {}),
    ...(o.email ? { customer_email: o.email } : {}),
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: "usd",
          unit_amount: o.cents,
          product_data: { name: `StormSync Weather gift · ${o.name}` },
        },
      },
    ],
    metadata: {
      ...o.meta,
      kind: "gift",
      ...(o.user ? { user_id: o.user } : {}),
    },
    success_url: `${o.origin}/gift?sent=1`,
    cancel_url: `${o.origin}/gift`,
  });
  return session.url;
}

/** The Storm Day Pass: one payment, 24 hours of everything. */
export async function dayPassCheckoutUrl(o: {
  user: string;
  email?: string | null;
  cents: number;
  hours: number;
  origin: string;
}) {
  const session = await stripe<{ url: string }>("checkout/sessions", {
    mode: "payment",
    client_reference_id: o.user,
    ...(o.email ? { customer_email: o.email } : {}),
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: "usd",
          unit_amount: o.cents,
          product_data: {
            name: `StormSync Weather · Storm Day Pass (${o.hours} hours)`,
          },
        },
      },
    ],
    metadata: { user_id: o.user, kind: "daypass" },
    success_url: `${o.origin}/api/billing/daypass?session={CHECKOUT_SESSION_ID}`,
    cancel_url: `${o.origin}/join?canceled=1`,
  });
  return session.url;
}

/** One Checkout Session, read back (to confirm a Day Pass on return). */
export async function getCheckoutSession(id: string) {
  const r = await fetch(
    `https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(id)}`,
    {
      headers: { Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}` },
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    },
  );
  if (!r.ok) return null;
  return (await r.json()) as {
    id: string;
    payment_status: string;
    client_reference_id: string | null;
    metadata?: Record<string, string>;
    amount_total?: number;
  };
}

/** Stripe's billing portal: update the card, see invoices, cancel. */
export async function portalUrl(customer: string, origin: string) {
  const s = await stripe<{ url: string }>("billing_portal/sessions", {
    customer,
    return_url: `${origin}/join`,
  });
  return s.url;
}

/** Cancels a subscription at once (a member deleting their account). */
export async function cancelSubscription(id: string) {
  const r = await fetch(
    `https://api.stripe.com/v1/subscriptions/${encodeURIComponent(id)}`,
    {
      method: "DELETE",
      headers: { Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}` },
      cache: "no-store",
      signal: AbortSignal.timeout(15000),
    },
  );
  // Already canceled is fine: the point is that nothing bills again.
  if (!r.ok && r.status !== 404) throw new Error(`Stripe ${r.status}`);
}

/**
 * A donation Checkout: a one-time gift, or a monthly one (a subscription). Marked
 * `kind: donation` so the webhook records it as a gift and never as a plan.
 */
export async function donationCheckoutUrl(o: {
  cents: number;
  monthly: boolean;
  name: string | null;
  message: string | null;
  wall: boolean;
  user: string | null;
  email?: string | null;
  origin: string;
}) {
  const metadata = {
    kind: "donation",
    name: o.name ?? "",
    message: o.message ?? "",
    wall: o.wall ? "1" : "0",
    user_id: o.user ?? "",
  };
  const session = await stripe<{ url: string }>("checkout/sessions", {
    mode: o.monthly ? "subscription" : "payment",
    ...(o.monthly ? {} : { submit_type: "donate" }),
    ...(o.email ? { customer_email: o.email } : {}),
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: "usd",
          unit_amount: o.cents,
          ...(o.monthly ? { recurring: { interval: "month" } } : {}),
          product_data: {
            name: o.monthly
              ? "Monthly gift to StormSync Weather"
              : "Gift to StormSync Weather",
          },
        },
      },
    ],
    metadata,
    ...(o.monthly
      ? { subscription_data: { metadata } }
      : {
          payment_intent_data: {
            metadata,
            description: "Donation to StormSync Weather",
          },
        }),
    success_url: `${o.origin}/donate?thanks=1`,
    cancel_url: `${o.origin}/donate`,
  });
  return session.url;
}
