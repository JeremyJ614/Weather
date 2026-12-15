"use client";

import { useActionState, useEffect, useState } from "react";
import { Gift } from "lucide-react";
import { buyGift } from "./actions";
import s from "./Gift.module.css";

type T = { id: string; name: string; month: number; year: number };
const money = (c: number) => `$${(c / 100).toFixed(2)}`;

/** Pick a plan and a length, say who it's for, pay once (W9-11). */
export function GiftForm({ tiers }: { tiers: T[] }) {
  const [tier, setTier] = useState(tiers[Math.min(1, tiers.length - 1)]?.id);
  const [months, setMonths] = useState<"1" | "12">("1");
  const [state, act, pending] = useActionState(buyGift, {});
  useEffect(() => {
    if (state.url) location.assign(state.url);
  }, [state.url]);
  const t = tiers.find((x) => x.id === tier);
  const price = t ? (months === "12" ? t.year : t.month) : 0;
  return (
    <form action={act} className={s.form}>
      <input type="hidden" name="tier" value={tier} />
      <input type="hidden" name="months" value={months} />
      <fieldset className={s.tiers}>
        <legend>Plan</legend>
        {tiers.map((x) => (
          <button
            key={x.id}
            type="button"
            aria-pressed={x.id === tier}
            onClick={() => setTier(x.id)}
          >
            {x.name}
          </button>
        ))}
      </fieldset>
      <fieldset className={s.len}>
        <legend>How long</legend>
        {(["1", "12"] as const).map((m) => (
          <button
            key={m}
            type="button"
            aria-pressed={months === m}
            onClick={() => setMonths(m)}
          >
            {m === "1" ? "One month" : "One year"}
          </button>
        ))}
      </fieldset>
      <label>
        Their name
        <input name="toName" maxLength={60} autoComplete="off" />
      </label>
      <label>
        Their email
        <input
          name="to"
          type="email"
          inputMode="email"
          required
          maxLength={120}
          autoComplete="off"
        />
      </label>
      <label>
        From
        <input name="fromName" maxLength={60} autoComplete="name" />
      </label>
      <label>
        A note (optional)
        <textarea name="message" maxLength={280} rows={3} />
      </label>
      {state.error && (
        <p role="alert" className={s.err}>
          {state.error}
        </p>
      )}
      <button type="submit" className={s.cta} disabled={pending || !t}>
        <Gift aria-hidden />
        {pending ? "Opening checkout…" : `Send the gift · ${money(price)}`}
      </button>
      <p className={s.fine}>
        One payment, nothing renews. We email them a gift card with their code
        as soon as it&apos;s paid, and you get a copy.
      </p>
    </form>
  );
}
