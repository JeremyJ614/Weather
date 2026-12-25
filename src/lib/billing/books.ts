/**
 * The Money room's arithmetic (upgrade 11.2, zzw7b:7): what came in each month and from where,
 * supporters gained and lost, and what the next months bring. Pure, so it is tested alone; Stripe
 * is read in `stripe.ts`. Months are Central time, the owner's own.
 */
export type Move = { at: number; cents: number; fee: number };
export type Paid = { at: number; cents: number; gift: boolean };
export type Sub = {
  from: number;
  /** When it ended, or is set to end. */
  to: number | null;
  live: boolean;
  /** Cents each time it renews. */
  cents: number;
  every: "month" | "year";
  gift: boolean;
  renews: number | null;
  /** Whose it is, when they have an account. */
  user?: string;
};
export type Raw = {
  /** Money in (above zero) and money given back (below), with Stripe's fee. */
  moves: Move[];
  /** Paid invoices: a plan's, or a monthly gift's. */
  paid: Paid[];
  /** One-time gifts, from the app's own list. */
  gifts: { at: number; cents: number }[];
  subs: Sub[];
};
export type Month = {
  key: string;
  plans: number;
  gifts: number;
  /** Day passes and gift plans: what is left of the money in. */
  other: number;
  back: number;
  fee: number;
  net: number;
  gained: number;
  lost: number;
  /** Supporters at the end of the month. */
  total: number;
};
export type Ahead = {
  key: string;
  /** If nobody joins or leaves: monthly payments, and the yearly ones due that month. */
  sure: number;
  /** With the last three months' joining and leaving carried on. */
  likely: number;
};
export type Books = {
  months: Month[];
  ahead: Ahead[];
  /** What comes in every month, a yearly plan counted as a twelfth. */
  monthly: number;
  supporters: number;
  /** Supporters a month, from the last three full months; null before there are two. */
  trend: number | null;
  empty: boolean;
};

const inCentral = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Chicago",
  year: "numeric",
  month: "2-digit",
});
export const monthOf = (t: number) => inCentral.format(t).slice(0, 7);
export const plusMonths = (key: string, n: number) => {
  const [y, m] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
};

export const PAST = 12;
export const NEXT = 6;

export function books(raw: Raw, now: number): Books {
  const here = monthOf(now);
  const keys = Array.from({ length: PAST }, (_, i) =>
    plusMonths(here, i - PAST + 1),
  );
  const row = new Map(
    keys.map((key) => [
      key,
      { all: 0, plans: 0, gifts: 0, back: 0, fee: 0, gained: 0, lost: 0 },
    ]),
  );
  const at = (t: number) => row.get(monthOf(t));
  for (const m of raw.moves) {
    const r = at(m.at);
    if (!r) continue;
    if (m.cents > 0) r.all += m.cents;
    else r.back -= m.cents;
    r.fee += m.fee;
  }
  for (const p of raw.paid) {
    const r = at(p.at);
    if (r) r[p.gift ? "gifts" : "plans"] += p.cents;
  }
  for (const g of raw.gifts) {
    const r = at(g.at);
    if (r) r.gifts += g.cents;
  }
  for (const s of raw.subs) {
    const a = at(s.from);
    if (a) a.gained++;
    if (!s.live && s.to) {
      const b = at(s.to);
      if (b) b.lost++;
    }
  }
  const supporters = raw.subs.filter((s) => s.live).length;
  // Counted back from today, so a supporter from before the first month is in every total.
  let total = supporters;
  const months: Month[] = [...keys].reverse().map((key) => {
    const r = row.get(key)!;
    const m = {
      key,
      plans: r.plans,
      gifts: r.gifts,
      other: Math.max(0, r.all - r.plans - r.gifts),
      back: r.back,
      fee: r.fee,
      net: r.all - r.back - r.fee,
      gained: r.gained,
      lost: r.lost,
      total,
    };
    total += r.lost - r.gained;
    return m;
  });
  months.reverse();

  const live = raw.subs.filter((s) => s.live);
  const each = live.reduce((a, s) => a + (s.every === "year" ? 0 : s.cents), 0);
  const monthly = live.reduce(
    (a, s) => a + (s.every === "year" ? s.cents / 12 : s.cents),
    0,
  );
  const full = months.slice(-4, -1);
  const active = full.filter((m) => m.total || m.gained || m.lost).length;
  const trend =
    active >= 2
      ? full.reduce((a, m) => a + m.gained - m.lost, 0) / full.length
      : null;
  const price = supporters ? monthly / supporters : 0;
  const ahead = Array.from({ length: NEXT }, (_, i): Ahead => {
    const key = plusMonths(here, i + 1);
    const yearly = live.reduce(
      (a, s) =>
        a +
        (s.every === "year" && s.renews && monthOf(s.renews) === key
          ? s.cents
          : 0),
      0,
    );
    const sure = Math.round(each + yearly);
    return {
      key,
      sure,
      likely: Math.max(0, Math.round(sure + (trend ?? 0) * (i + 1) * price)),
    };
  });
  return {
    months,
    ahead,
    monthly: Math.round(monthly),
    supporters,
    trend,
    empty: !raw.moves.length && !raw.subs.length && !raw.gifts.length,
  };
}
