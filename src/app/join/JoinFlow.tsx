"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "@/components/IntentLink";
import {
  ArrowLeft,
  Bell,
  Check,
  Crown,
  Database,
  House,
  MapPin,
  ShieldCheck,
  Smartphone,
  Tornado,
  Zap,
} from "lucide-react";
import { enablePush } from "@/features/notify/push";
import { addPlace, read, write } from "@/features/location/store";
import { placeAt } from "@/lib/weather/here";
import { snap } from "@/lib/weather/geo";
import { savePlan, startTrial, type PlanResult } from "./actions";
import { PaySheet } from "./PaySheet";
import { BillingToggle } from "@/components/pricing/Prism";
import { VitraCard, VitraStage } from "@/components/pricing/Vitra";
import s from "./JoinFlow.module.css";
import { StarBorder } from "@/components/fx/StarBorder";

export type FlowTier = {
  id: string;
  name: string;
  tagline: string;
  month: number;
  year: number;
  /** Three things this plan adds, from the pages it opens. */
  outcomes: string[];
};
type Cycle = "month" | "year";

const WHY = [
  {
    id: "basic",
    icon: House,
    label: "Keep my family safe",
    sub: "Alerts, radar and outlooks for home",
  },
  {
    id: "chasers",
    icon: Tornado,
    label: "I chase storms",
    sub: "Chase tools, soundings, the Chasers Log",
  },
  {
    id: "advanced",
    icon: Database,
    label: "I love weather data",
    sub: "Engines, archives and model runs",
  },
  {
    id: "vip",
    icon: Zap,
    label: "Give me everything",
    sub: "Every page, every engine",
  },
] as const;

const STEPS = ["Why", "Plan", "Pay", "Set up"];
const money = (c: number) => `$${(c / 100).toFixed(2)}`;

/** The price rolls to its new value (W9-1). */
function Roll({ cents }: { cents: number }) {
  const [shown, setShown] = useState(cents);
  const from = useRef(cents);
  useEffect(() => {
    const a = from.current;
    if (a === cents || matchMedia("(prefers-reduced-motion: reduce)").matches) {
      from.current = cents;
      queueMicrotask(() => setShown(cents));
      return;
    }
    const t0 = performance.now();
    let raf = 0;
    const tick = (t: number) => {
      const k = Math.min((t - t0) / 450, 1);
      const v = a + (cents - a) * (1 - (1 - k) ** 3);
      from.current = v;
      setShown(v);
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [cents]);
  return <>{money(Math.round(shown))}</>;
}

/**
 * Plans and Pricing as four screens (W9-1): why you're here, the one plan picked for you (the
 * price rolls between monthly and yearly), paying inside the site (W9-5, wallets first W9-6),
 * then a welcome that sets up location, warnings and the home screen app (W9-9). The owner's
 * sign up questions stay: a guest makes the free account (email, then the welcome questions)
 * between Plan and Pay and comes straight back here. Every plan, add-on and code is still a tap
 * away under "Compare every plan".
 */
export function JoinFlow({
  tiers,
  signedIn,
  hasProfile,
  trial,
  founder,
  start,
  note,
  full,
}: {
  tiers: FlowTier[];
  signedIn: boolean;
  hasProfile: boolean;
  trial: { days: number; eligible: boolean } | null;
  /** Founding Members is on: the first paid members keep their price (W9-10). */
  founder: boolean;
  start: { step: number; tier: string | null; cycle: Cycle; all: boolean };
  /** A locked page sent them here. */
  note: string | null;
  full: React.ReactNode;
}) {
  const paidTiers = tiers.filter((t) => t.month > 0);
  const near = (id: string | null) =>
    paidTiers.find((t) => t.id === id) ??
    paidTiers[Math.min(1, paidTiers.length - 1)];
  const [step, setStep] = useState(start.step);
  const [tier, setTier] = useState(() => near(start.tier));
  const [cycle, setCycle] = useState<Cycle>(start.cycle);
  const [all, setAll] = useState(start.all);
  const [chose, setChose] = useState<string | null>(start.tier);
  const [pay, setPay] = useState<{ secret: string; pk: string } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, go] = useTransition();
  const top = useRef<HTMLDivElement>(null);

  useEffect(() => {
    top.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [step]);

  if (!tier) return <>{full}</>;
  const perMonth = cycle === "year" ? Math.round(tier.year / 12) : tier.month;
  const saves =
    tier.year > 0 && tier.month > 0
      ? Math.round((1 - tier.year / (tier.month * 12)) * 100)
      : 0;
  const isTrial = tier.id === "vip" && trial?.eligible && cycle === "month";
  const back = `/join?flow=pay&tier=${tier.id}&cycle=${cycle}`;

  const pick = (id: string) => {
    setChose(id);
    setTier(near(id));
    setTimeout(() => setStep(1), 260);
  };

  const result = (r: PlanResult) => {
    if ("error" in r) return setMsg(r.error);
    if (r.status === "checkout") {
      if (r.secret && r.pk) return setPay({ secret: r.secret, pk: r.pk });
      if (r.url) return location.assign(r.url);
    }
    if ("status" in r && r.status === "free") return setStep(3);
    setMsg(
      "Your plan is saved. Card payments open soon; nothing has been charged.",
    );
  };

  const checkout = () =>
    go(async () => {
      setMsg(null);
      result(
        isTrial
          ? await startTrial(true)
          : await savePlan(
              { tier: tier.id as never, cycle, pages: [], addons: [] },
              "",
              true,
            ),
      );
    });

  return (
    <>
      <section className={s.flow} ref={top} aria-label="Join StormSync">
        <div className={s.sky} aria-hidden>
          <i />
          <i />
          <i />
        </div>
        <ol className={s.prog} aria-label={`Step ${step + 1} of 4`}>
          {STEPS.map((x, i) => (
            <li key={x} data-on={i <= step || undefined}>
              <b />
              <span>{x}</span>
            </li>
          ))}
        </ol>

        <div className={s.stage}>
          {step === 0 && (
            <div className={s.step} key="why">
              <p className={s.eyebrow}>StormSync Weather</p>
              <h1 className={s.h}>What brings you to SSWX?</h1>
              <p className={s.sub}>
                One tap. We pick the plan that fits, and you can change it any
                time.
              </p>
              {note && <p className={s.note}>{note}</p>}
              <div className={s.opts}>
                {WHY.map((w, i) => (
                  <button
                    key={w.id}
                    type="button"
                    className={s.opt}
                    data-sel={chose === w.id || undefined}
                    style={{ animationDelay: `${80 + i * 70}ms` }}
                    onClick={() => pick(w.id)}
                  >
                    <span className={s.ic}>
                      <w.icon aria-hidden />
                    </span>
                    <span>
                      {w.label}
                      <small>{w.sub}</small>
                    </span>
                  </button>
                ))}
              </div>
              <Link href="/signup" className={s.free}>
                Or start free, no card
              </Link>
            </div>
          )}

          {step === 1 && (
            <div className={s.step} key="plan">
              <button
                type="button"
                className={s.back}
                onClick={() => setStep(0)}
              >
                <ArrowLeft aria-hidden /> Back
              </button>
              <h2 className={s.h}>Your plan</h2>
              <VitraStage
                photo="/extras/slides/mothership.webp"
                credit="Sean Waugh, NOAA/NSSL"
              >
                <BillingToggle
                  value={cycle}
                  onChange={setCycle}
                  options={[
                    { id: "month", label: "Monthly" },
                    {
                      id: "year",
                      label: "Yearly",
                      note: saves > 0 ? `Save ${saves}%` : undefined,
                    },
                  ]}
                />
                <div className={s.panes} role="group" aria-label="Plans">
                  {paidTiers.map((t) => (
                    <VitraCard
                      key={t.id}
                      active={t.id === tier.id}
                      onClick={() => setTier(t)}
                      label={`${t.name}, ${money(cycle === "year" ? Math.round(t.year / 12) : t.month)} a month`}
                    >
                      <b className={s.paneName}>{t.name}</b>
                      <span className={s.panePrice}>
                        {money(
                          cycle === "year" ? Math.round(t.year / 12) : t.month,
                        )}
                        <small>/mo</small>
                      </span>
                    </VitraCard>
                  ))}
                </div>
                <VitraCard active>
                  <article className={`${s.plan} ${s.planGlass}`}>
                    <span className={s.ribbon}>Picked for you</span>
                    <h3>{tier.name}</h3>
                    <p className={s.tag}>{tier.tagline}</p>
                    <p className={s.price}>
                      <b>
                        <Roll cents={perMonth} />
                      </b>
                      <small>
                        {cycle === "year"
                          ? ` a month, ${money(tier.year)} billed yearly`
                          : " a month"}
                      </small>
                    </p>
                    {isTrial && (
                      <p className={s.trialTag}>
                        Free for {trial!.days} days, then {money(tier.month)} a
                        month
                      </p>
                    )}
                    <ul className={s.outs}>
                      {tier.outcomes.map((o) => (
                        <li key={o}>
                          <Check aria-hidden /> {o}
                        </li>
                      ))}
                    </ul>
                  </article>
                </VitraCard>
              </VitraStage>
              <ul className={s.trust}>
                <li>
                  <ShieldCheck aria-hidden /> Cancel in two taps
                </li>
                {founder && (
                  <li>
                    <Crown aria-hidden /> Founders keep this price for life
                  </li>
                )}
                <li>
                  <Check aria-hidden /> No ads, ever
                </li>
              </ul>
              <StarBorder block>
                <button
                  type="button"
                  className={s.cta}
                  onClick={() => setStep(2)}
                >
                  Continue
                </button>
              </StarBorder>
              <Link href="/signup" className={s.free}>
                Start free instead
              </Link>
            </div>
          )}

          {step === 2 && (
            <div className={s.step} key="pay">
              <button
                type="button"
                className={s.back}
                onClick={() => setStep(1)}
              >
                <ArrowLeft aria-hidden /> Back
              </button>
              <h2 className={s.h}>Pay your way</h2>
              <div className={s.summary}>
                <span>
                  <b>{tier.name}</b>
                  <small>{cycle === "year" ? "Yearly" : "Monthly"}</small>
                </span>
                <b>
                  {isTrial
                    ? "Free today"
                    : money(cycle === "year" ? tier.year : tier.month)}
                </b>
              </div>
              {!signedIn ? (
                <>
                  <p className={s.sub}>
                    First, your free account: an email and a few quick
                    questions. You come straight back here to pay.
                  </p>
                  <Link
                    href={`/signup?next=${encodeURIComponent(back)}`}
                    className={s.cta}
                  >
                    Create my account
                  </Link>
                  <Link
                    href={`/login?next=${encodeURIComponent(back)}`}
                    className={s.free}
                  >
                    I already have an account
                  </Link>
                </>
              ) : !hasProfile ? (
                <>
                  <p className={s.sub}>
                    A few quick questions first, then you come right back.
                  </p>
                  <Link
                    href={`/welcome?next=${encodeURIComponent(back)}`}
                    className={s.cta}
                  >
                    Finish my profile
                  </Link>
                </>
              ) : (
                <>
                  <p className={s.sub}>
                    Apple Pay and Google Pay come first when your phone has
                    them, or pay by card. You stay right here.
                  </p>
                  <button
                    type="button"
                    className={s.cta}
                    disabled={busy}
                    onClick={checkout}
                  >
                    {busy
                      ? "Opening payment…"
                      : isTrial
                        ? `Start my free ${trial!.days} days`
                        : `Start ${tier.name}`}
                  </button>
                </>
              )}
              {msg && (
                <p className={s.payErr} role="status">
                  {msg}
                </p>
              )}
              <p className={s.fine}>
                Payments by Stripe. Change or cancel any time in Manage billing.
              </p>
            </div>
          )}

          {step === 3 && <SetUp key="done" />}
        </div>
      </section>

      {step < 3 && (
        <div className={s.allWrap}>
          <button
            type="button"
            className={s.all}
            aria-expanded={all}
            onClick={() => setAll(!all)}
          >
            {all ? "Hide the full plan builder" : "Compare every plan"}
          </button>
        </div>
      )}
      {all && step < 3 && full}
      {pay && (
        <PaySheet
          secret={pay.secret}
          pk={pay.pk}
          title={`${tier.name} · ${cycle === "year" ? "yearly" : "monthly"}`}
          onClose={() => setPay(null)}
        />
      )}
    </>
  );
}

type Prompt = Event & { prompt: () => Promise<void> };

/** Step four (W9-9): rain to celebrate, then location, warnings and the home screen app. */
function SetUp() {
  const [loc, setLoc] = useState<"off" | "busy" | "on" | string>("off");
  const [warn, setWarn] = useState<"off" | "busy" | "on" | string>("off");
  const [inst, setInst] = useState<"off" | "on" | "ios">("off");
  const [prompt, setPrompt] = useState<Prompt | null>(null);
  useEffect(() => {
    const take = (e: Event) => {
      e.preventDefault();
      setPrompt(e as Prompt);
    };
    addEventListener("beforeinstallprompt", take);
    if (matchMedia("(display-mode: standalone)").matches)
      queueMicrotask(() => setInst("on"));
    return () => removeEventListener("beforeinstallprompt", take);
  }, []);

  const useLoc = () => {
    if (!("geolocation" in navigator))
      return setLoc("This device can't share its location.");
    setLoc("busy");
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const [lat, lon] = snap(pos.coords.latitude, pos.coords.longitude);
        try {
          const { label } = await placeAt(lat, lon).catch(() => ({
            label: "My location",
          }));
          const next = addPlace(read(), {
            label,
            lat,
            lon,
            source: "gps",
          });
          if (next) write(next);
          setLoc("on");
        } catch {
          setLoc("Your place couldn't be looked up. Try again.");
        }
      },
      () => setLoc("Location is blocked. You can add a place later."),
      { enableHighAccuracy: false, timeout: 12000, maximumAge: 600000 },
    );
  };
  const useWarn = async () => {
    setWarn("busy");
    const err = await enablePush();
    setWarn(err ?? "on");
  };
  const useInst = async () => {
    if (prompt) {
      await prompt.prompt();
      setInst("on");
    } else setInst("ios");
  };
  const row = (
    icon: React.ReactNode,
    label: string,
    state: string,
    act: () => void,
  ) => (
    <div className={s.tg}>
      <span className={s.tgIc}>{icon}</span>
      <span className={s.tgL}>
        {label}
        {state !== "on" && state !== "off" && state !== "busy" && (
          <small>{state}</small>
        )}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={state === "on"}
        aria-label={label}
        className={s.sw}
        disabled={state === "busy" || state === "on"}
        onClick={act}
      />
    </div>
  );
  return (
    <div className={`${s.step} ${s.done}`}>
      <div className={s.rain} aria-hidden>
        {Array.from({ length: 36 }, (_, i) => (
          <i
            key={i}
            style={{
              left: `${(i * 37) % 100}%`,
              animationDelay: `${((i * 53) % 90) / 100}s`,
              animationDuration: `${0.7 + ((i * 29) % 50) / 100}s`,
            }}
          />
        ))}
      </div>
      <div className={s.badge} aria-hidden>
        <Zap />
      </div>
      <h2 className={s.h}>You&apos;re in.</h2>
      <p className={s.sub}>Three quick switches and your sky is set up.</p>
      {row(<MapPin aria-hidden />, "Use my location for alerts", loc, useLoc)}
      {row(<Bell aria-hidden />, "Tornado and severe warnings", warn, useWarn)}
      {row(
        <Smartphone aria-hidden />,
        "Add SSWX to my home screen",
        inst === "ios" ? "In Safari: Share, then Add to Home Screen." : inst,
        useInst,
      )}
      <Link href="/dashboard" className={s.cta}>
        Open my dashboard
      </Link>
    </div>
  );
}
