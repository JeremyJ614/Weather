/**
 * The Daily Brief's "For you" strip (W5-1): the three things that matter today
 * where you live, picked by rules over data the page already has. No AI, so it
 * costs nothing and never invents a reason.
 */
import type { Brief } from "@/lib/brief/compose";
import type { Hour } from "@/lib/weather/types";
import { windMph } from "@/lib/air/scales";

export type ForYouKind =
  | "alert"
  | "severe"
  | "snow"
  | "ice"
  | "rain"
  | "storms"
  | "freeze"
  | "cold"
  | "heat"
  | "wind"
  | "air"
  | "swing"
  | "fog"
  | "nice";

export type ForYou = {
  kind: ForYouKind;
  /** Higher matters more; the strip shows the top three. */
  score: number;
  title: string;
  /** Why this made the list, in one plain line. */
  why: string;
  /** What to do about it. */
  todo: string;
  /** When, as an ISO time (rendered in the place's zone), or a day part. */
  at: string | null;
  window?: string;
};

const SPC_RANK: Record<string, number> = {
  TSTM: 1,
  MRGL: 2,
  SLGT: 3,
  ENH: 4,
  MDT: 5,
  HIGH: 6,
};
const SPC_WORD: Record<string, string> = {
  TSTM: "General thunderstorms",
  MRGL: "A marginal severe risk",
  SLGT: "A slight severe risk",
  ENH: "An enhanced severe risk",
  MDT: "A moderate severe risk",
  HIGH: "A high severe risk",
};

/** What to do, for alerts where "know your shelter" would be the wrong advice. */
const TODO: [RegExp, string][] = [
  [/flood/i, "Never drive or walk through moving water. Turn around."],
  [
    /winter|snow|blizzard|ice storm|squall/i,
    "Stay off the roads if you can. If you must go, pack a blanket and water.",
  ],
  [
    /freez|frost|cold|chill/i,
    "Cover skin, bring pets in, protect plants and drip your faucets.",
  ],
  [/heat/i, "Drink water, rest in the shade and check on older neighbors."],
  [/red flag|fire/i, "No burning today, and put cigarettes all the way out."],
  [/fog|smoke|dust/i, "Slow down, low beams on, extra room between cars."],
  [
    /^(high |extreme )?wind /i,
    "Tie down what can blow away and stay clear of big trees.",
  ],
];

const has = (h: Hour, re: RegExp) => re.test(h.short);
const first = (hours: Hour[], test: (h: Hour) => boolean) =>
  hours.find(test) ?? null;

/** Score every candidate headline and return the best three. */
export function forYou(
  b: Brief,
  hourly: Hour[],
  wideWindow: (fromIso: string, toIso: string) => string,
): ForYou[] {
  const hours = hourly.slice(0, 24);
  const out: ForYou[] = [];
  const hi =
    b.today?.high ??
    (hours.length ? Math.max(...hours.map((h) => h.temp)) : null);
  const lo =
    b.today?.low ??
    (hours.length ? Math.min(...hours.map((h) => h.temp)) : null);

  // 1. A warning or advisory in force beats everything.
  const alert = b.alerts[0];
  if (alert) {
    const warn = /warning/i.test(alert.event);
    out.push({
      kind: "alert",
      score: warn ? 100 : 72,
      title: alert.event,
      why: alert.headline || `${alert.event} in effect for your area.`,
      todo:
        TODO.find(([re]) => re.test(alert.event))?.[1] ??
        (warn
          ? "Know where you will shelter and keep alerts on."
          : "Plan around it and check back before you head out."),
      at: alert.ends,
      window: alert.ends ? "until" : undefined,
    });
  }

  // 2. Severe risk from SPC, timed to the stormiest hours.
  const rank = b.spc ? (SPC_RANK[b.spc] ?? 0) : 0;
  if (rank >= 1) {
    const storm = hours.filter((h) => has(h, /thunder|t-storm/i));
    const from = storm[0]?.start ?? null;
    const to = storm[storm.length - 1]?.start ?? null;
    out.push({
      kind: rank >= 2 ? "severe" : "storms",
      score: [0, 30, 55, 70, 84, 94, 99][rank]!,
      title: rank >= 2 ? SPC_WORD[b.spc!]! : "Thunderstorms around",
      why:
        rank >= 2
          ? `The Storm Prediction Center has your area in ${SPC_WORD[b.spc!]!.toLowerCase()} today.`
          : "Lightning is possible even without severe weather.",
      todo:
        rank >= 4
          ? "Have a plan to get to shelter fast and a way to hear warnings."
          : rank >= 2
            ? "Keep an eye on the sky this afternoon and alerts on."
            : "When thunder roars, head indoors.",
      at: from,
      window: from && to && to !== from ? wideWindow(from, to) : undefined,
    });
  }

  // 3. Snow and ice, from the hourly wording.
  const snow = first(hours, (h) => has(h, /snow|flurr|blizzard/i));
  if (snow)
    out.push({
      kind: "snow",
      score: /heavy|blizzard/i.test(snow.short) ? 90 : 76,
      title: /heavy|blizzard/i.test(snow.short)
        ? "Heavy snow"
        : "Snow on the way",
      why: `${snow.short} in the forecast.`,
      todo: "Leave extra time and clear the car before you go.",
      at: snow.start,
    });
  const ice = first(hours, (h) => has(h, /freezing|sleet|ice/i));
  if (ice)
    out.push({
      kind: "ice",
      score: 88,
      title: "Icy roads possible",
      why: `${ice.short} in the forecast.`,
      todo: "Bridges and overpasses ice first. Slow down.",
      at: ice.start,
    });

  // 4. Rain timing.
  if (b.rain.startsAt && !snow) {
    out.push({
      kind: "rain",
      score: 38 + Math.round(b.rain.peakPop / 3),
      title: b.rain.peakPop >= 70 ? "Rain moves in" : "Rain is possible",
      why: `Chances climb to ${b.rain.peakPop}%.`,
      todo: "Bring an umbrella and give yourself extra time.",
      at: b.rain.startsAt,
    });
  }

  // 5. Cold mornings and freezes.
  if (lo != null && lo <= 32) {
    const hard = lo <= 24;
    const cold = first(hours, (h) => h.temp <= 32);
    out.push({
      kind: "freeze",
      score: hard ? 74 : 60,
      title: hard ? "Hard freeze" : "Freezing temperatures",
      why: `Low near ${Math.round(lo)}°F.`,
      todo: hard
        ? "Drip faucets, cover plants and bring pets inside."
        : "Cover tender plants and scrape the windshield early.",
      at: cold?.start ?? null,
    });
  } else if (lo != null && lo <= 40) {
    out.push({
      kind: "cold",
      score: 28,
      title: "Chilly start",
      why: `Low near ${Math.round(lo)}°F.`,
      todo: "Grab a jacket for the morning.",
      at: first(hours, (h) => h.temp <= 40)?.start ?? null,
    });
  }

  // 6. Heat.
  if (hi != null && hi >= 92) {
    const peak = hours.reduce<Hour | null>(
      (a, h) => (!a || h.temp > a.temp ? h : a),
      null,
    );
    out.push({
      kind: "heat",
      score: hi >= 103 ? 86 : hi >= 98 ? 72 : 54,
      title: hi >= 103 ? "Dangerous heat" : "Hot afternoon",
      why: `High near ${Math.round(hi)}°F.`,
      todo: "Drink water early, find shade and check on neighbors.",
      at: peak?.start ?? null,
    });
  }

  // 7. Wind.
  const windy = hours.reduce<{ h: Hour; mph: number } | null>((a, h) => {
    const mph = windMph(h.wind);
    return !a || mph > a.mph ? { h, mph } : a;
  }, null);
  if (windy && windy.mph >= 22)
    out.push({
      kind: "wind",
      score: windy.mph >= 40 ? 78 : windy.mph >= 30 ? 58 : 40,
      title: windy.mph >= 40 ? "Damaging wind possible" : "Windy",
      why: `Wind up to ${Math.round(windy.mph)} mph.`,
      todo:
        windy.mph >= 40
          ? "Tie down anything loose outside."
          : "Secure trash cans and patio furniture.",
      at: windy.h.start,
    });

  // 8. Air quality.
  if (b.aqi != null && b.aqi > 100)
    out.push({
      kind: "air",
      score: b.aqi > 150 ? 80 : 62,
      title: b.aqi > 150 ? "Unhealthy air" : "Air quality alert",
      why: `Air quality index ${b.aqi}.`,
      todo:
        b.aqi > 150
          ? "Keep time outside short and windows closed."
          : "Sensitive groups should take it easy outdoors.",
      at: null,
    });

  // 9. A big change tomorrow.
  if (b.today?.high != null && b.tomorrow?.high != null) {
    const d = b.tomorrow.high - b.today.high;
    if (Math.abs(d) >= 15)
      out.push({
        kind: "swing",
        score: 48,
        title: d < 0 ? "Big cool down tomorrow" : "Big warm up tomorrow",
        why: `Tomorrow is about ${Math.abs(d)}° ${d < 0 ? "cooler" : "warmer"}.`,
        todo:
          d < 0 ? "Have the heavier coat ready." : "Lighter layers tomorrow.",
        at: null,
        window: "Tomorrow",
      });
  }

  // 10. Fog.
  const fog = first(hours, (h) => has(h, /fog/i));
  if (fog)
    out.push({
      kind: "fog",
      score: 44,
      title: "Patchy fog",
      why: `${fog.short} in the forecast.`,
      todo: "Low beams and extra following distance.",
      at: fog.start,
    });

  // 11. A genuinely nice day deserves a line too.
  if (
    hi != null &&
    hi >= 62 &&
    hi <= 84 &&
    b.rain.peakPop < 25 &&
    !alert &&
    rank === 0 &&
    (windy?.mph ?? 0) < 18
  )
    out.push({
      kind: "nice",
      score: 26,
      title: "A great day outside",
      why: `${b.today?.short ?? "Dry"}, high near ${Math.round(hi)}°F.`,
      todo: "Take the long way home.",
      at: null,
    });

  return out.sort((a, z) => z.score - a.score).slice(0, 3);
}
