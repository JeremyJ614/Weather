"use client";

import { useState, useTransition } from "react";
import { ExternalLink, WalletCards } from "lucide-react";
import type { PaySheet } from "@/lib/billing/checkout";
import { savePayKey, turnOnWallets } from "./actions";

const btn =
  "min-h-11 rounded-xl border border-[var(--lit-line)] bg-bg px-4 text-sm font-semibold text-accent disabled:opacity-50";

/**
 * Admin → Pricing: members pay in a sheet on our own page instead of leaving for Stripe's
 * (upgrade 8.4, owner's pick zzw4:8). Two taps for the owner: paste one public key, then ask Stripe
 * to show Apple Pay and Google Pay here.
 */
export function PayInside({
  pk,
  env,
  cards,
  wallets,
}: {
  pk: string;
  env: boolean;
  cards: boolean;
  wallets?: PaySheet["wallets"];
}) {
  const [key, setKey] = useState(pk);
  const [saved, setSaved] = useState(pk);
  const [w, setW] = useState(wallets);
  const [msg, setMsg] = useState<{ text: string; bad?: boolean } | null>(null);
  const [pending, start] = useTransition();
  const on = Boolean(saved) || env;
  const tell = (r: { error?: string; ok?: string } | null) =>
    setMsg(r?.error ? { text: r.error, bad: true } : { text: r?.ok ?? "" });

  return (
    <section className="grid gap-3 rounded-2xl border border-line bg-surface p-4">
      <div className="flex items-start gap-3">
        <WalletCards
          className="mt-0.5 size-5 shrink-0 text-accent"
          aria-hidden
        />
        <div className="grid flex-1 gap-0.5">
          <b>Pay inside the site</b>
          <small className="text-[12.5px] text-muted">
            {on
              ? "On. Members pay in a sheet that slides up here, without leaving the page."
              : "Off. Members are sent to Stripe's own page to pay. Paste your publishable key to keep them here."}
          </small>
        </div>
        <span
          className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${on ? "border-[var(--lit-line)] text-accent" : "border-line text-muted"}`}
        >
          {on ? "On" : "Off"}
        </span>
      </div>
      <form
        className="grid gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            const r = await savePayKey(key);
            tell(r);
            if (r?.ok) setSaved(key.trim());
          });
        }}
      >
        <label className="grid gap-1 text-sm">
          <span className="text-muted">Stripe publishable key</span>
          <input
            value={key}
            onChange={(e) => setKey(e.target.value)}
            placeholder="pk_live_…"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            className="mono min-h-11 w-full rounded-xl border border-line bg-bg px-3 text-[13px]"
          />
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="submit"
            disabled={pending || key.trim() === saved}
            className={btn}
          >
            {saved && !key.trim() ? "Remove key" : "Save key"}
          </button>
          <a
            href="https://dashboard.stripe.com/apikeys"
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-11 items-center gap-1.5 px-2 text-sm text-accent"
          >
            Find it in Stripe <ExternalLink className="size-3.5" aria-hidden />
          </a>
        </div>
      </form>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line pt-3">
        <dl className="flex flex-1 gap-5 text-sm">
          {(
            [
              ["Apple Pay", w?.apple],
              ["Google Pay", w?.google],
            ] as const
          ).map(([name, st]) => (
            <div key={name} className="grid">
              <dt className="text-xs text-muted">{name}</dt>
              <dd className={st === "active" ? "text-accent" : "text-muted"}>
                {st === "active"
                  ? "On"
                  : w
                    ? "Waiting on Stripe"
                    : "Not set up"}
              </dd>
            </div>
          ))}
        </dl>
        <button
          type="button"
          disabled={pending || !cards}
          onClick={() =>
            start(async () => {
              const r = await turnOnWallets();
              tell(r);
              if (r?.wallets) setW(r.wallets);
            })
          }
          className={btn}
        >
          {w?.apple === "active" ? "Check again" : "Turn on Apple Pay"}
        </button>
      </div>
      {msg?.text && (
        <p
          role="status"
          className={`text-sm ${msg.bad ? "text-text" : "text-accent"}`}
        >
          {msg.text}
        </p>
      )}
    </section>
  );
}
