"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "@/components/IntentLink";
import { useViewer } from "@/features/account/useViewer";
import { manageBilling, savePlan } from "@/app/join/actions";
import { PaySheet } from "@/app/join/PaySheet";
import s from "./Teaser.module.css";
import { StarBorder } from "@/components/fx/StarBorder";

const money = (c: number) => `$${(c / 100).toFixed(2)}`;

/**
 * The teaser's way in. A guest signs up or logs in; a signed-in member whose plan doesn't
 * open this page unlocks it right here (W9-2): a sheet names the one plan that opens it, pays
 * in the site (wallets first) and comes back to this page, which then opens.
 */
export function TeaserActions({
  slug,
  label,
  tier,
}: {
  slug: string;
  label: string;
  tier: { id: string; name: string; month: number } | null;
}) {
  const { signedIn, pending } = useViewer();
  const [sheet, setSheet] = useState(false);
  const [pay, setPay] = useState<{ secret: string; pk: string } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, go] = useTransition();
  const next = encodeURIComponent(`/${slug}`);
  const from = `from=teaser&page=${slug}`;

  // Back from paying: the plan turns on within a few seconds, then the page opens.
  useEffect(() => {
    if (!new URLSearchParams(location.search).has("unlocked")) return;
    queueMicrotask(() => setMsg("Payment received. Opening the page…"));
    const t = setTimeout(() => location.replace(`/${slug}`), 3500);
    return () => clearTimeout(t);
  }, [slug]);

  if (pending)
    return <div className={s.actions} aria-busy style={{ minHeight: 108 }} />;

  if (!signedIn)
    return (
      <>
        <div className={s.actions}>
          <Link href={`/signup?next=${next}&${from}`} className={s.primary}>
            Open {label}
          </Link>
          <Link href={`/login?next=${next}`} className={s.ghost}>
            I have an account
          </Link>
        </div>
        <StarBorder block>
          <Link href={`/join?${from}`} className={s.plans}>
            See every plan
          </Link>
        </StarBorder>
      </>
    );

  const unlock = () =>
    go(async () => {
      setMsg(null);
      if (!tier) return;
      const r = await savePlan(
        { tier: tier.id as never, cycle: "month", pages: [], addons: [] },
        "",
        true,
        `/${slug}`,
      );
      if ("error" in r) {
        // A running plan changes in billing (Stripe prorates it).
        if (/Manage billing/.test(r.error)) {
          const b = await manageBilling();
          if (b.url) return location.assign(b.url);
        }
        return setMsg(r.error);
      }
      if (r.status === "checkout") {
        if (r.secret && r.pk) return setPay({ secret: r.secret, pk: r.pk });
        if (r.url) return location.assign(r.url);
      }
      setMsg("Your plan is saved. Card payments open soon.");
    });

  return (
    <>
      <div className={s.actions}>
        <button
          type="button"
          className={s.primary}
          onClick={() => setSheet(true)}
        >
          Unlock {label}
        </button>
      </div>
      <StarBorder block>
        <Link href={`/join?locked=${slug}`} className={s.plans}>
          See every plan
        </Link>
      </StarBorder>
      {msg && (
        <p className={s.msg} role="status">
          {msg}
        </p>
      )}
      {sheet && !pay && (
        <div
          className={s.scrim}
          role="dialog"
          aria-modal
          aria-label={`Unlock ${label}`}
          onClick={(e) => e.target === e.currentTarget && setSheet(false)}
        >
          <div className={s.sheet}>
            <span className={s.grip} aria-hidden />
            {tier ? (
              <>
                <div className={s.row}>
                  <div>
                    <b className={s.tier}>{tier.name}</b>
                    <small>Opens {label} and every page on the plan</small>
                  </div>
                  <b className={s.cost}>
                    {money(tier.month)}
                    <small>/mo</small>
                  </b>
                </div>
                <button
                  type="button"
                  className={s.primary}
                  disabled={busy}
                  onClick={unlock}
                >
                  {busy ? "Opening payment…" : "Pay and unlock"}
                </button>
                <p className={s.small}>
                  Apple Pay and Google Pay first when your phone has them. You
                  stay on this page; it opens the moment you pay.
                </p>
              </>
            ) : (
              <p className={s.small}>
                This page isn&apos;t on a plan right now.
              </p>
            )}
            <button
              type="button"
              className={s.ghost}
              onClick={() => setSheet(false)}
            >
              Not now
            </button>
          </div>
        </div>
      )}
      {pay && tier && (
        <PaySheet
          secret={pay.secret}
          pk={pay.pk}
          title={`Unlock ${label} · ${tier.name}`}
          onClose={() => {
            setPay(null);
            setSheet(false);
          }}
        />
      )}
    </>
  );
}
