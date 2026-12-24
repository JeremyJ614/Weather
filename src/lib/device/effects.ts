import type { Tier } from "./tier";

/**
 * How much visual effect this device gets (upgrade 8.2, owner's pick zzw5:19): measured once and
 * remembered, or chosen by the member in Settings. Kept on the device only: a phone and a computer
 * on one account can differ.
 */
export type Effects = "auto" | Tier;
export const EFFECTS_KEY = "sswx-effects";
export const TIER_KEY = "sswx-tier";

const DAY = 864e5;
/** How long a measurement holds. A slow answer is asked again soon: the phone may just have been busy. */
export const HOLDS: Record<Tier, number> = {
  high: 30 * DAY,
  mid: 10 * DAY,
  low: 2 * DAY,
};
/** The answer, how long it holds, and the frames a second it was based on. */
export type Measured = { t: Tier; until: number; fps?: number };

const isTier = (x: unknown): x is Tier =>
  x === "high" || x === "mid" || x === "low";

export function readEffects(): Effects {
  try {
    const v = localStorage.getItem(EFFECTS_KEY);
    return isTier(v) ? v : "auto";
  } catch {
    return "auto";
  }
}

export function readMeasured(now: number): Measured | null {
  try {
    const m = JSON.parse(localStorage.getItem(TIER_KEY) || "null") as Measured;
    return m && isTier(m.t) && m.until > now ? m : null;
  } catch {
    return null;
  }
}

export function saveMeasured(t: Tier, now: number, fps?: number) {
  try {
    localStorage.setItem(
      TIER_KEY,
      JSON.stringify({ t, until: now + HOLDS[t], fps } satisfies Measured),
    );
  } catch {}
}

/** Saves the member's choice and shows it at once. "auto" goes back to what was measured. */
export function chooseEffects(e: Effects, now: number): Tier | null {
  try {
    if (e === "auto") localStorage.removeItem(EFFECTS_KEY);
    else localStorage.setItem(EFFECTS_KEY, e);
  } catch {}
  const t = e === "auto" ? (readMeasured(now)?.t ?? null) : e;
  if (t) document.documentElement.dataset.tier = t;
  return t;
}

/**
 * Runs in the page's head, before anything is drawn, so a phone never starts with one look and
 * switches to another. The same rules as tierFromHints() when nothing is saved yet.
 */
export const effectsBootScript = `(function(){try{var d=document.documentElement,n=navigator,l=localStorage,ok=/^(high|mid|low)$/,t=l.getItem("${EFFECTS_KEY}");
if(!ok.test(t)){var s=null;try{s=JSON.parse(l.getItem("${TIER_KEY}")||"null")}catch(_){}
if(s&&ok.test(s.t)&&s.until>Date.now())t=s.t;else{var c=n.connection,m=n.deviceMemory||4,k=n.hardwareConcurrency||4;
t=(c&&c.saveData)||matchMedia("(prefers-reduced-motion: reduce)").matches||m<=2||k<=2?"low":m<=4||k<=4?"mid":"high"}}
d.dataset.tier=t}catch(_){}})();`;
