"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "@/components/IntentLink";
import {
  ArrowLeft,
  Bell,
  Check,
  Crown,
  Database,
  Gift,
  House,
  MapPin,
  ShieldCheck,
  Smartphone,
  Ticket,
  Tornado,
  Zap,
} from "lucide-react";
import { enablePush } from "@/features/notify/push";
import { addPlace, read, write } from "@/features/location/store";
import { placeAt } from "@/lib/weather/here";
import { snap } from "@/lib/weather/geo";
import {
  activePromos,
  dealFor,
  thenText,
  type Billing,
  type Choice,
} from "@/lib/billing/plans";
import { useBackSteps } from "@/components/flow/useBackSteps";
import { checkCoupon, savePlan, startTrial, type PlanResult } from "./actions";
import { PaySheet } from "./PaySheet";
import { Perks, type PerksData, type PromoChip } from "./Perks";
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
type Coupon = { code: string; kind: string; amount: number };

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
/** Starting free: the account, its questions, then the same welcome a paid member gets. */
const FREE = `/signup?next=${encodeURIComponent("/join?flow=free")}`;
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
 * between Plan and Pay and comes straight back here. Every offer running today is on top as a
 * ticket, already taken off the prices below, and a code goes in on the Pay screen (owner,
 * 2026-12-29). Add-ons and the full comparison are a tap away under "Compare every plan".
 */
export function JoinFlow({
  tiers,
  signedIn,
  hasProfile,
  billing,
  claims,
  today,
  sellable,
  perks,
  promos,
  start,
  note,
  full,
}: {
  tiers: FlowTier[];
  signedIn: boolean;
  hasProfile: boolean;
  billing: Billing;
  claims: Record<string, number>;
  today: string;
  sellable: string[];
  perks: PerksData;
  promos: PromoChip[];
  start: {
    step: number;
    tier: string | null;
    cycle: Cycle;
    all: boolean;
    /** A code carried through making the account, or in a shared link. */
    code: string;
    /** The offer an account was made for. */
    offer: string | null;
    /** Back to buy the Day Pass. */
    pass: boolean;
    /** Just paid, rather than starting free. */
    paid: boolean;
  };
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
  const [code, setCode] = useState(start.code);
  const [coding, setCoding] = useState(Boolean(start.code));
  const [coupon, setCoupon] = useState<Coupon | null>(null);
  const [codeMsg, setCodeMsg] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [busy, go] = useTransition();
  const router = useRouter();
  const top = useRef<HTMLDivElement>(null);
  const seen = useRef(start.step);
  const show = useCallback((n: number) => {
    setPay(null);
    setStep(n);
  }, []);
  const back = useBackSteps(step, show);

  useEffect(() => {
    if (seen.current === step) return;
    seen.current = step;
    top.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  }, [step]);

  /** Tries a code on a plan. A gift's code opens on its own page. */
  const apply = useCallback(
    async (raw: string, plan: string) => {
      const c = raw.trim().toUpperCase();
      if (!c) return;
      if (c.startsWith("GIFT")) {
        router.push(`/redeem?code=${encodeURIComponent(c)}`);
        return;
      }
      setChecking(true);
      const ok = await checkCoupon(c, plan).catch(() => null);
      setChecking(false);
      setCoupon(ok);
      setCodeMsg(
        ok
          ? `${ok.code} is on: ${ok.kind === "percent" ? `${ok.amount}%` : money(ok.amount)} off your first payment.`
          : "That code doesn't work on this plan. Check the spelling, or try another plan.",
      );
    },
    [router],
  );
  const carried = useRef(false);
  const startPlan = tier?.id;
  useEffect(() => {
    if (carried.current || !start.code || !startPlan) return;
    carried.current = true;
    queueMicrotask(() => void apply(start.code, startPlan));
  }, [apply, start.code, startPlan]);

  if (!tier) return <>{full}</>;
  const perMonth = cycle === "year" ? Math.round(tier.year / 12) : tier.month;
  const saves =
    tier.year > 0 && tier.month > 0
      ? Math.round((1 - tier.year / (tier.month * 12)) * 100)
      : 0;
  const trial = perks.trial;
  const isTrial =
    tier.id === "vip" && trial?.eligible && cycle === "month" && !coupon;
  const choice: Choice = {
    tier: tier.id as Choice["tier"],
    cycle,
    pages: [],
    addons: [],
  };
  const deal = dealFor(
    billing,
    choice,
    sellable,
    activePromos(billing, claims, today, choice),
    {
      coupon,
      credit: perks.dayPass?.credit,
      lasting: perks.responder?.status === "approved" ? perks.responder.pct : 0,
    },
  );
  const less = !isTrial && deal.first[0] < deal.full;
  const now = isTrial ? 0 : deal.first[0];
  const after = isTrial
    ? `Then ${money(tier.month)} a month after ${trial!.days} days.`
    : thenText(deal.first, deal.regular, cycle);
  const home = `/join?flow=pay&tier=${tier.id}&cycle=${cycle}${coupon ? `&code=${coupon.code}` : ""}`;

  const choose = (t: FlowTier) => {
    setTier(t);
    setMsg(null);
    if (coupon && t.id !== tier.id) void apply(coupon.code, t.id);
  };
  const pick = (id: string) => {
    setChose(id);
    choose(near(id));
    setTimeout(() => setStep(1), 260);
  };
  /** An offer's button: a plan it works on, with the price already lower. */
  const usePromo = (p: PromoChip) => {
    if (p.tiers?.length && !p.tiers.includes(tier.id)) choose(near(p.tiers[0]));
    if (p.yearPct && !p.months?.length) setCycle("year");
    else if (p.months?.length) setCycle("month");
    setStep(1);
    top.current?.scrollIntoView({ block: "start", behavior: "smooth" });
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

  const checkout = (inSite = true) =>
    go(async () => {
      setMsg(null);
      result(
        await (
          isTrial
            ? startTrial(inSite)
            : savePlan(choice, coupon?.code ?? "", inSite)
        ).catch((): PlanResult => ({
          error:
            "That didn't go through. Check your connection and try again; nothing was charged.",
        })),
      );
    });

  return (
    <>
      {step < 2 && (
        <div className={s.offers}>
          <Perks
            d={perks}
            promos={promos}
            openAt={start.offer}
            autoPass={start.pass}
            onPromo={usePromo}
            onTrial={() => {
              const vip = tiers.find((t) => t.id === "vip");
              if (vip) setTier(vip);
              setCoupon(null);
              setCodeMsg(null);
              setCycle("month");
              setStep(2);
            }}
          />
        </div>
      )}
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
              <Link href={FREE} className={s.free}>
                Or start free, no card
              </Link>
              <p className={s.gifts}>
                <Link href="/redeem">
                  <Ticket aria-hidden /> Open a gift
                </Link>
                <Link href="/gift">
                  <Gift aria-hidden /> Give a plan
                </Link>
              </p>
            </div>
          )}

          {step === 1 && (
            <div className={s.step} key="plan">
              <button type="button" className={s.back} onClick={back}>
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
                      onClick={() => choose(t)}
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
                    <span className={s.ribbon}>
                      {chose === tier.id ? "Picked for you" : "Your pick"}
                    </span>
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
                    {(isTrial || less) && (
                      <p className={s.deal} role="status">
                        <b>
                          {now === 0 ? "Free today" : `${money(now)} today`}
                        </b>
                        <span>
                          {isTrial
                            ? `VIP free for ${trial!.days} days`
                            : deal.off.map((o) => o.label).join(" + ")}
                          <small>{after}</small>
                        </span>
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
                {perks.founder && perks.founder.left > 0 && (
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
                  {isTrial
                    ? "Start my free week"
                    : `Continue · ${now === 0 ? "free" : money(now)} today`}
                </button>
              </StarBorder>
              <Link href={FREE} className={s.free}>
                Start free instead
              </Link>
            </div>
          )}

          {step === 2 && (
            <div className={s.step} key="pay">
              <button type="button" className={s.back} onClick={back}>
                <ArrowLeft aria-hidden /> Back
              </button>
              <h2 className={s.h}>
                {signedIn && hasProfile ? "Last step" : "Almost there"}
              </h2>
              <div className={s.bill}>
                <p>
                  <span>
                    {tier.name}, {cycle === "year" ? "yearly" : "monthly"}
                  </span>
                  <b>{money(deal.full)}</b>
                </p>
                {isTrial ? (
                  <p data-off>
                    <span>{trial!.days} days free</span>
                    <b>−{money(deal.full)}</b>
                  </p>
                ) : (
                  deal.off.map((o) => (
                    <p key={o.label} data-off>
                      <span>{o.label}</span>
                      <b>−{money(o.cents)}</b>
                    </p>
                  ))
                )}
                <p data-total>
                  <span>Today</span>
                  <b>{now === 0 ? "Free" : <Roll cents={now} />}</b>
                </p>
                <small>{after}</small>
              </div>
              {coding ? (
                <form
                  className={s.code}
                  onSubmit={(e) => {
                    e.preventDefault();
                    void apply(code, tier.id);
                  }}
                >
                  <Ticket aria-hidden />
                  <input
                    value={code}
                    onChange={(e) => setCode(e.target.value.toUpperCase())}
                    placeholder="Promo or gift code"
                    aria-label="Promo or gift code"
                    autoCapitalize="characters"
                    autoComplete="off"
                    enterKeyHint="done"
                    maxLength={24}
                  />
                  {coupon ? (
                    <button
                      type="button"
                      onClick={() => {
                        setCoupon(null);
                        setCode("");
                        setCodeMsg(null);
                      }}
                    >
                      Remove
                    </button>
                  ) : (
                    <button type="submit" disabled={!code.trim() || checking}>
                      {checking ? "Checking…" : "Apply"}
                    </button>
                  )}
                  {codeMsg && (
                    <small role="status" data-ok={coupon ? "" : undefined}>
                      {codeMsg}
                    </small>
                  )}
                </form>
              ) : (
                <button
                  type="button"
                  className={s.haveCode}
                  onClick={() => setCoding(true)}
                >
                  <Ticket aria-hidden /> Have a code?
                </button>
              )}
              {!signedIn ? (
                <>
                  <p className={s.sub}>
                    First, your free account: an email and a few quick
                    questions. You come straight back here to pay.
                  </p>
                  <Link
                    href={`/signup?next=${encodeURIComponent(home)}`}
                    className={s.cta}
                  >
                    Create my account
                  </Link>
                  <Link
                    href={`/login?next=${encodeURIComponent(home)}`}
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
                    href={`/welcome?next=${encodeURIComponent(home)}`}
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
                    onClick={() => checkout()}
                  >
                    {busy
                      ? "Opening payment…"
                      : isTrial
                        ? `Start my free ${trial!.days} days`
                        : now === 0
                          ? `Start ${tier.name} free`
                          : `Pay ${money(now)} and start`}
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

          {step === 3 && <SetUp key="done" paid={start.paid} />}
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
          title={`${tier.name} · ${now === 0 ? "free" : money(now)} today`}
          onClose={() => setPay(null)}
          onHosted={() => {
            setPay(null);
            checkout(false);
          }}
        />
      )}
    </>
  );
}

type Prompt = Event & { prompt: () => Promise<void> };

/** Step four (W9-9): rain to celebrate, then location, warnings and the home screen app. */
function SetUp({ paid }: { paid: boolean }) {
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
      <p className={s.sub}>
        {paid
          ? "Your plan turns on within a minute, and your receipt is on its way by email. "
          : "Everything free is open now, and you can pick a plan any time. "}
        Three quick switches and your sky is set up.
      </p>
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
