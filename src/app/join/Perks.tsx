"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import Link from "@/components/IntentLink";
import {
  BadgeCheck,
  ChevronDown,
  Clock,
  Crown,
  Shield,
  Sparkles,
  Ticket,
} from "lucide-react";
import { askResponder, buyDayPass, startTrial } from "./actions";
import s from "./Perks.module.css";

export type PerksData = {
  signedIn: boolean;
  founder: { left: number; of: number } | null;
  trial: { eligible: boolean; days: number; price: number } | null;
  dayPass: {
    price: number;
    hours: number;
    until: number | null;
    /** Running right now (worked out on the server). */
    active: boolean;
    credit: number;
  } | null;
  responder: {
    pct: number;
    status: "none" | "pending" | "approved" | "declined";
  } | null;
  justBought: boolean;
};

/** A launch promo from admin → Pricing, shown as one more chip. */
export type PromoChip = {
  id: string;
  name: string;
  blurb: string;
  left?: number;
  firstN?: number;
};

const money = (c: number) => `$${(c / 100).toFixed(2)}`;
const ROLES = [
  "SKYWARN spotter",
  "Firefighter",
  "EMS",
  "Police",
  "Emergency manager",
  "Other first responder",
];

/**
 * Post-launch A4 offers on the Join page (Founding Member spots, the 7-day VIP trial, the Storm
 * Day Pass, the spotter / first-responder discount) and the launch promos, folded into one row
 * of chips under the headline that open in place (W8-8, W9-15), so the plans come first. Each
 * shows only while the owner has it switched on (admin → Pricing → Promotions). A guest's trial
 * button starts sign up and comes back here with `?trial=start`, which opens checkout (W8-10).
 */
export function Perks({
  d,
  promos = [],
  autoTrial = false,
}: {
  d: PerksData;
  promos?: PromoChip[];
  autoTrial?: boolean;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [state, act, sending] = useActionState(askResponder, {});
  const fired = useRef(false);
  const autoGo = Boolean(autoTrial && d.signedIn && d.trial?.eligible);
  useEffect(() => {
    // Back from sign up with the free week chosen: open its checkout straight away.
    if (!autoGo || fired.current) return;
    fired.current = true;
    queueMicrotask(() => {
      setOpen("trial");
      setBusy("trial");
    });
    void startTrial().then((res) => {
      const r = res as { error?: string; url?: string };
      if (r.url) location.href = r.url;
      else {
        setErr(r.error ?? "Something went wrong. Try again.");
        setBusy(null);
      }
    });
  }, [autoGo]);
  if (!d.founder && !d.trial && !d.dayPass && !d.responder && !promos.length)
    return null;
  const go = async (
    k: string,
    fn: () => Promise<{ error?: string; url?: string } | object>,
  ) => {
    setBusy(k);
    setErr(null);
    const r = (await fn()) as { error?: string; url?: string };
    if (r.url) location.href = r.url;
    else {
      setErr(r.error ?? "Something went wrong. Try again.");
      setBusy(null);
    }
  };
  const passOn = Boolean(d.dayPass?.active && d.dayPass.until);
  const chips: { id: string; icon: React.ReactNode; label: string }[] = [
    ...(d.trial
      ? [
          {
            id: "trial",
            icon: <BadgeCheck aria-hidden />,
            label: `VIP free for ${d.trial.days} days`,
          },
        ]
      : []),
    ...(d.founder
      ? [
          {
            id: "founder",
            icon: <Crown aria-hidden />,
            label: `Founders: ${d.founder.left} left`,
          },
        ]
      : []),
    ...promos.map((p) => ({
      id: `promo-${p.id}`,
      icon: <Sparkles aria-hidden />,
      label:
        p.left !== undefined && p.firstN ? `${p.name}: ${p.left} left` : p.name,
    })),
    ...(d.dayPass
      ? [
          {
            id: "pass",
            icon: <Ticket aria-hidden />,
            label: passOn ? "Day Pass on" : "Storm Day Pass",
          },
        ]
      : []),
    ...(d.responder
      ? [
          {
            id: "responder",
            icon: <Shield aria-hidden />,
            label: `Responders ${d.responder.pct}% off`,
          },
        ]
      : []),
  ];
  const promo = promos.find((p) => `promo-${p.id}` === open);
  return (
    <section className={s.perks} aria-label="Offers">
      <div className={s.chips}>
        {chips.map((c) => (
          <button
            key={c.id}
            type="button"
            className={s.chip}
            aria-expanded={open === c.id}
            aria-controls="join-offer"
            onClick={() => setOpen(open === c.id ? null : c.id)}
          >
            {c.icon}
            {c.label}
            <ChevronDown aria-hidden className={s.chev} />
          </button>
        ))}
      </div>
      <div id="join-offer" className={s.open}>
        {promo && (
          <article className={s.card} key={promo.id}>
            <Sparkles aria-hidden />
            <div>
              <h3>{promo.name}</h3>
              <p>{promo.blurb}</p>
              {promo.left !== undefined && promo.firstN && (
                <>
                  <div className={s.spots} aria-hidden>
                    <i
                      style={{
                        transform: `scaleX(${promo.left / promo.firstN})`,
                      }}
                    />
                  </div>
                  <b className={s.count}>
                    {promo.left} of {promo.firstN} left
                  </b>
                </>
              )}
            </div>
          </article>
        )}
        {d.founder && open === "founder" && (
          <article className={s.card} data-tone="gold" data-holo>
            <Crown aria-hidden />
            <div>
              <h3>Founding Members</h3>
              <p>
                The first {d.founder.of} paid members keep their price for as
                long as they stay, and get the gold Founder badge.
              </p>
              <div
                className={s.spots}
                aria-label={`${d.founder.left} spots left`}
              >
                <i
                  style={{
                    transform: `scaleX(${d.founder.left / d.founder.of})`,
                  }}
                />
              </div>
              <b className={s.count}>
                {d.founder.left} of {d.founder.of} spots left
              </b>
            </div>
          </article>
        )}
        {d.trial && open === "trial" && (
          <article className={s.card}>
            <BadgeCheck aria-hidden />
            <div>
              <h3>Try VIP free for {d.trial.days} days</h3>
              <p>
                Every page, card on file, then {money(d.trial.price)} a month.
                Cancel any time in one tap; we remind you before it ends.
              </p>
              {d.trial.eligible && !d.signedIn ? (
                <Link
                  className={s.btn}
                  href={`/signup?next=${encodeURIComponent("/join?trial=start")}`}
                >
                  Start my free week
                </Link>
              ) : d.trial.eligible ? (
                <button
                  type="button"
                  className={s.btn}
                  disabled={busy !== null}
                  onClick={() => go("trial", startTrial)}
                >
                  {busy === "trial"
                    ? "Opening checkout…"
                    : "Start my free week"}
                </button>
              ) : (
                <small className={s.muted}>
                  The trial is for members who haven&apos;t had a paid plan yet.
                </small>
              )}
            </div>
          </article>
        )}
        {d.dayPass && open === "pass" && (
          <article className={s.card}>
            <Ticket aria-hidden />
            <div>
              <h3>Storm Day Pass</h3>
              {passOn ? (
                <p className={s.on}>
                  <Clock aria-hidden /> Your pass is on until{" "}
                  {new Date(d.dayPass.until!).toLocaleTimeString("en-US", {
                    weekday: "short",
                    hour: "numeric",
                    minute: "2-digit",
                  })}
                  . Every page is open.
                </p>
              ) : (
                <p>
                  {money(d.dayPass.price)} for {d.dayPass.hours} hours of
                  everything, VIP included. For the one big day.
                  {d.dayPass.credit > 0 &&
                    ` Your last pass takes ${money(d.dayPass.credit)} off your first month.`}
                </p>
              )}
              {!passOn && (
                <button
                  type="button"
                  className={s.btn}
                  disabled={!d.signedIn || busy !== null}
                  onClick={() => go("pass", buyDayPass)}
                >
                  {busy === "pass"
                    ? "Opening checkout…"
                    : d.signedIn
                      ? `Get a Day Pass · ${money(d.dayPass.price)}`
                      : "Sign in to buy"}
                </button>
              )}
            </div>
          </article>
        )}
        {d.responder && open === "responder" && (
          <article className={s.card}>
            <Shield aria-hidden />
            <div>
              <h3>Spotters and first responders</h3>
              <p>
                {d.responder.pct}% off any plan for as long as you have it:
                SKYWARN spotters, firefighters, EMS, police and emergency
                managers.
              </p>
              {d.responder.status === "approved" ? (
                <p className={s.on}>
                  You&apos;re approved. The discount is applied at checkout.
                </p>
              ) : d.responder.status === "pending" || state.ok ? (
                <p className={s.on}>
                  {state.ok ?? "Your request is in. We'll let you know soon."}
                </p>
              ) : d.signedIn ? (
                <form action={act} className={s.form}>
                  <label>
                    Role
                    <select name="role" defaultValue="" required>
                      <option value="" disabled>
                        Choose…
                      </option>
                      {ROLES.map((r) => (
                        <option key={r}>{r}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Agency, department or spotter ID
                    <input name="agency" maxLength={120} required />
                  </label>
                  <label>
                    Photo of your ID or spotter card
                    <input name="photo" type="file" accept="image/*" required />
                  </label>
                  {state.error && (
                    <small className={s.err}>{state.error}</small>
                  )}
                  <button type="submit" className={s.btn} disabled={sending}>
                    {sending ? "Sending…" : "Ask for the discount"}
                  </button>
                  <small className={s.muted}>
                    Only the team sees the photo, and only to check it.
                  </small>
                </form>
              ) : (
                <small className={s.muted}>Sign in to ask for it.</small>
              )}
            </div>
          </article>
        )}
      </div>
      {err && (
        <p className={s.err} role="alert">
          {err}
        </p>
      )}
    </section>
  );
}
