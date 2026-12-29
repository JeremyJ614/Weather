"use client";

import { useEffect, useRef, useState } from "react";
import Link from "@/components/IntentLink";
import { Clock } from "lucide-react";
import { buyDayPass, startTrial, type PlanResult } from "./actions";
import { PaySheet } from "./PaySheet";
import { Responder } from "./Responder";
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

/** A promotion from admin → Pricing that comes off a plan's first payments. */
export type PromoChip = {
  id: string;
  name: string;
  blurb: string;
  months?: number[];
  yearPct?: number;
  tiers?: string[];
  left?: number;
  firstN?: number;
};

const money = (c: number) => `$${(c / 100).toFixed(2)}`;

/** The few big characters on a ticket's stub: what the offer is worth. */
function worth(p: PromoChip): [string, string] {
  const m = p.months?.[0];
  if (m === 100) return ["FREE", "first month"];
  if (m) return [`${m}%`, "off to start"];
  if (p.yearPct) return [`${p.yearPct}%`, "off the year"];
  return ["DEAL", "today"];
}

type Ticket = {
  id: string;
  big: string;
  small: string;
  name: string;
  text: React.ReactNode;
  meter?: { left: number; of: number };
  action?: React.ReactNode;
  gold?: boolean;
};

/**
 * Every offer running today as a row of tickets (owner, 2026-12-29): what it is worth, what it
 * does, how many are left, and one button that applies it. Shown first thing on Join, so nobody
 * has to look for a deal. Each shows only while the owner has it switched on (admin → Pricing →
 * Promotions). A guest's button makes the free account and comes back to the same offer.
 */
export function Perks({
  d,
  promos = [],
  openAt = null,
  autoPass = false,
  onPromo,
  onTrial,
}: {
  d: PerksData;
  promos?: PromoChip[];
  /** The offer to open first, back from making an account for it. */
  openAt?: string | null;
  autoPass?: boolean;
  /** Shows the plan with this promotion taken off. */
  onPromo?: (p: PromoChip) => void;
  /** Takes the trial to the payment step. Without it, its checkout opens here. */
  onTrial?: () => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [asking, setAsking] = useState(openAt === "responder");
  const [pay, setPay] = useState<{ secret: string; pk: string } | null>(null);
  const fired = useRef(false);

  const go = async (k: string, fn: () => Promise<PlanResult>) => {
    setBusy(k);
    setErr(null);
    const r = await fn().catch(() => ({
      error: "That didn't go through. Check your connection and try again.",
    }));
    if ("status" in r && r.status === "checkout") {
      if (r.secret && r.pk) setPay({ secret: r.secret, pk: r.pk });
      else return location.assign(r.url);
    } else
      setErr(
        "error" in r ? r.error : "Something went wrong. Try again in a moment.",
      );
    setBusy(null);
  };
  const passGo = Boolean(
    autoPass && d.signedIn && d.dayPass && !d.dayPass.active,
  );
  useEffect(() => {
    // Back from making an account to buy the Day Pass: open its checkout straight away.
    if (!passGo || fired.current) return;
    fired.current = true;
    queueMicrotask(() => void go("pass", buyDayPass));
  }, [passGo]);

  const tickets: Ticket[] = [];
  if (d.trial)
    tickets.push({
      id: "trial",
      big: `${d.trial.days}`,
      small: "days free",
      name: "Try VIP free",
      text: `Every page for ${d.trial.days} days, then ${money(d.trial.price)} a month. Cancel in one tap; we remind you before it ends.`,
      action: !d.trial.eligible ? (
        <small className={s.muted}>
          For members who haven&apos;t had a paid plan yet.
        </small>
      ) : onTrial ? (
        <button type="button" className={s.btn} onClick={onTrial}>
          Start my free week
        </button>
      ) : (
        <button
          type="button"
          className={s.btn}
          disabled={busy !== null}
          onClick={() => void go("trial", () => startTrial(true))}
        >
          {busy === "trial" ? "Opening checkout…" : "Start my free week"}
        </button>
      ),
    });
  for (const p of promos) {
    const [big, small] = worth(p);
    tickets.push({
      id: p.id,
      big,
      small,
      name: p.name,
      text: `${p.blurb}. It comes off by itself, no code needed.`,
      meter:
        p.left !== undefined && p.firstN
          ? { left: p.left, of: p.firstN }
          : undefined,
      action: onPromo && (
        <button type="button" className={s.btn} onClick={() => onPromo(p)}>
          See my price
        </button>
      ),
    });
  }
  if (d.founder)
    tickets.push({
      id: "founder",
      big: "LIFE",
      small: "same price",
      name: "Founding Members",
      gold: true,
      text: `The first ${d.founder.of} paid members keep their price for as long as they stay, and get the gold Founder badge.`,
      meter: { left: d.founder.left, of: d.founder.of },
    });
  if (d.dayPass)
    tickets.push({
      id: "pass",
      big: money(d.dayPass.price),
      small: `${d.dayPass.hours} hours`,
      name: "Storm Day Pass",
      text:
        d.dayPass.active && d.dayPass.until ? (
          <span className={s.on}>
            <Clock aria-hidden /> {d.justBought ? "Thank you! " : ""}Your pass
            is on until{" "}
            {new Date(d.dayPass.until).toLocaleTimeString("en-US", {
              weekday: "short",
              hour: "numeric",
              minute: "2-digit",
            })}
            . Every page is open.
          </span>
        ) : (
          `Everything, VIP included, for the one big day.${
            d.dayPass.credit > 0
              ? ` Your last pass takes ${money(d.dayPass.credit)} off your first month.`
              : ""
          }`
        ),
      action: d.dayPass.active ? undefined : d.signedIn ? (
        <button
          type="button"
          className={s.btn}
          disabled={busy !== null}
          onClick={() => void go("pass", buyDayPass)}
        >
          {busy === "pass"
            ? "Opening checkout…"
            : `Get a Day Pass · ${money(d.dayPass.price)}`}
        </button>
      ) : (
        <Link
          className={s.btn}
          href={`/signup?next=${encodeURIComponent("/join?pass=buy")}`}
        >
          Get a Day Pass · {money(d.dayPass.price)}
        </Link>
      ),
    });
  if (d.responder)
    tickets.push({
      id: "responder",
      big: `${d.responder.pct}%`,
      small: "off for good",
      name: "Spotters & first responders",
      text: `${d.responder.pct}% off any plan for as long as you have it.`,
      action:
        d.responder.status === "approved" ? (
          <span className={s.on}>Approved. It comes off at checkout.</span>
        ) : d.responder.status === "pending" ? (
          <span className={s.on}>Your request is in.</span>
        ) : (
          <button
            type="button"
            className={s.btn}
            aria-expanded={asking}
            aria-controls="join-responder"
            onClick={() => setAsking(!asking)}
          >
            {asking ? "Close" : "Get this discount"}
          </button>
        ),
    });
  if (!tickets.length) return null;

  return (
    <section className={s.perks} aria-label="Offers">
      <h2 className={s.head}>
        {tickets.length === 1
          ? "Today's offer"
          : `${tickets.length} offers today`}
      </h2>
      <ul className={s.deck} data-one={tickets.length === 1 || undefined}>
        {tickets.map((t) => (
          <li
            key={t.id}
            className={s.ticket}
            data-tone={t.gold ? "gold" : undefined}
          >
            <span className={s.stub}>
              <b data-long={t.big.length > 4 || undefined}>{t.big}</b>
              <small>{t.small}</small>
            </span>
            <div className={s.body}>
              <h3>{t.name}</h3>
              <p>{t.text}</p>
              {t.meter && (
                <>
                  <div className={s.spots} aria-hidden>
                    <i
                      style={{
                        transform: `scaleX(${t.meter.left / t.meter.of})`,
                      }}
                    />
                  </div>
                  <b className={s.count}>
                    {t.meter.left} of {t.meter.of} left
                  </b>
                </>
              )}
              {t.action}
            </div>
          </li>
        ))}
      </ul>
      {asking && d.responder && (
        <div id="join-responder" className={s.ask}>
          <h3>Spotters and first responders</h3>
          <p>
            For SKYWARN spotters, firefighters, EMS, police and emergency
            managers.
          </p>
          <Responder status={d.responder.status} signedIn={d.signedIn} />
        </div>
      )}
      {err && (
        <p className={s.err} role="alert">
          {err}
        </p>
      )}
      {pay && (
        <PaySheet
          secret={pay.secret}
          pk={pay.pk}
          title={`VIP · free for ${d.trial?.days ?? 7} days`}
          onClose={() => setPay(null)}
        />
      )}
    </section>
  );
}
