import type { Period } from "@/lib/weather/types";

/**
 * Which tarot card a week of real forecast draws, and what it says (The Weather Tarot, upgrade
 * 12.2). Every card has a weather meaning and a score; the strongest one is the week's card. Pure,
 * so it is tested.
 */
export type CardId =
  | "sun"
  | "moon"
  | "star"
  | "tower"
  | "chariot"
  | "hermit"
  | "temperance"
  | "wheel"
  | "empress"
  | "strength"
  | "priestess";
export const CARDS: Record<CardId, { no: string; name: string }> = {
  priestess: { no: "II", name: "The High Priestess" },
  empress: { no: "III", name: "The Empress" },
  chariot: { no: "VII", name: "The Chariot" },
  strength: { no: "VIII", name: "Strength" },
  hermit: { no: "IX", name: "The Hermit" },
  wheel: { no: "X", name: "Wheel of Fortune" },
  temperance: { no: "XIV", name: "Temperance" },
  tower: { no: "XVI", name: "The Tower" },
  star: { no: "XVII", name: "The Star" },
  moon: { no: "XVIII", name: "The Moon" },
  sun: { no: "XIX", name: "The Sun" },
};
export type Day = {
  /** "Mon" and "Monday". */
  d: string;
  name: string;
  hi: number;
  lo: number | null;
  short: string;
  night: string;
  wind: number;
  pop: number;
};
const topWind = (s: string) =>
  Math.max(0, ...(s.match(/\d+/g) ?? []).map(Number));

/** The next seven days, each with its own night. */
export function weekOf(daily: Period[], zone?: string): Day[] {
  const out: Day[] = [];
  daily.forEach((p, i) => {
    if (!p.isDay) return;
    const n = daily[i + 1] && !daily[i + 1].isDay ? daily[i + 1] : null;
    const at = new Date(p.start);
    const say = (weekday: "short" | "long") =>
      at.toLocaleDateString("en-US", { weekday, timeZone: zone });
    out.push({
      d: say("short"),
      name: say("long"),
      hi: p.temp,
      lo: n?.temp ?? null,
      short: p.short,
      night: n?.short ?? "",
      wind: Math.max(topWind(p.wind), n ? topWind(n.wind) : 0),
      pop: Math.max(p.pop ?? 0, n?.pop ?? 0),
    });
  });
  return out.slice(0, 7);
}

const plural = (n: number, one: string) =>
  `${["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven"][n] ?? n} ${one}${n === 1 ? "" : "s"}`;

/** Every card the week could draw, strongest first, with its reading in the week's own numbers. */
export function draws(
  days: Day[],
): { id: CardId; score: number; text: string }[] {
  if (!days.length) return [];
  const has = (d: Day, r: RegExp) => r.test(d.short) || r.test(d.night);
  const storm = days.filter(
    (d) => has(d, /thunder|t-storm|severe/i) && d.pop >= 30,
  );
  const snow = days.filter(
    (d) =>
      has(d, /snow|blizzard|flurr|sleet|ice|wintry|freezing/i) && d.pop >= 25,
  );
  const rain = days.filter(
    (d) => has(d, /rain|shower|drizzle/i) && d.pop >= 40 && !storm.includes(d),
  );
  const fog = days.filter((d) => has(d, /fog|haze|smoke/i));
  const bright = days.filter((d) => /sunny|clear/i.test(d.short));
  const gray = days.filter(
    (d) => /cloudy/i.test(d.short) && !/partly/i.test(d.short),
  );
  const clear = days.filter((d) => /clear/i.test(d.night));
  const by = (f: (d: Day) => number) =>
    [...days].sort((a, b) => f(b) - f(a))[0];
  const hot = by((d) => d.hi);
  const cool = by((d) => -d.hi);
  const wind = by((d) => d.wind);
  const cold = by((d) => -(d.lo ?? 999));
  const mean = days.reduce((s, d) => s + d.hi, 0) / days.length;
  const lo = cold.lo ?? 99;
  const list: { id: CardId; score: number; text: string }[] = [
    {
      id: "tower",
      score: storm.length ? 2.6 + storm.length * 1.5 : 0,
      text: storm.length
        ? `Storms ${storm.length > 1 ? `on ${plural(storm.length, "day").toLowerCase()}, first ${storm[0].name}` : `on ${storm[0].name}`}. Loose plans survive the shaking.`
        : "",
    },
    {
      id: "priestess",
      score: snow.length ? 2.4 + snow.length * 1.4 : 0,
      text: snow.length
        ? `Snow or ice in the air on ${plural(snow.length, "day").toLowerCase()}. The world goes quiet. Listen.`
        : "",
    },
    {
      id: "empress",
      score: rain.length * 1.35 + (rain.length > 1 ? 0.8 : 0),
      text: `Rain on ${plural(rain.length, "day").toLowerCase()}. Everything that grows says thank you.`,
    },
    {
      id: "chariot",
      score: (wind.wind - 14) / 3.4,
      text: `Winds near ${wind.wind} mph on ${wind.name}. Hold the reins, and your hat.`,
    },
    {
      id: "hermit",
      score: (24 - lo) / 6 + Math.max(0, (36 - mean) / 10),
      text: `Down to ${lo}° on ${cold.name} night. Stay in and light the lamp.`,
    },
    {
      id: "strength",
      score: (mean - 86) / 2.6,
      text: `Heat to ${hot.hi}° on ${hot.name}. Slow and steady wins this one.`,
    },
    {
      id: "wheel",
      score: (hot.hi - cool.hi - 16) / 4,
      text: `From ${hot.hi}° on ${hot.name} to ${cool.hi}° on ${cool.name}. Dress for both.`,
    },
    {
      id: "sun",
      score: bright.length * 0.72 + (mean > 52 && mean < 90 ? 0.9 : 0),
      text: `${plural(bright.length, "bright day")}. Say yes to everything outside.`,
    },
    {
      id: "star",
      score: clear.length * 0.62 + (mean <= 52 ? 0.7 : 0),
      text: `${plural(clear.length, "clear night")}. Look up and make a wish.`,
    },
    {
      id: "moon",
      score: fog.length * 1.3 + gray.length * 0.62,
      text: `${plural(new Set([...fog, ...gray]).size, "gray day")}. Go gently and trust your headlights.`,
    },
    {
      id: "temperance",
      score: 2.1,
      text: "A little of everything and too much of nothing. Enjoy the balance.",
    },
  ];
  return list.filter((x) => x.score > 0).sort((a, b) => b.score - a.score);
}
