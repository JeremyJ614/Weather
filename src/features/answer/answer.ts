import { forYou, type ForYou } from "@/features/forecast/forYou";
import { kindFor, type Kind } from "@/features/weather/kinds";
import { windMph } from "@/lib/air/scales";
import { dayParts, rainTiming, type Brief } from "@/lib/brief/compose";
import { delta, fmtWind, temp, type Units } from "@/lib/units";
import type { Hour, WeatherBundle } from "@/lib/weather/types";
import type { Mood } from "./words";

/**
 * The home page's one answer to "what matters today" (upgrade 10.4, zzw11:22): the Daily Brief's
 * own ranking of what matters, said in two or three giant words. Rules over real data, no AI.
 */
export type Answer = {
  id: string;
  mood: Mood;
  /** Two or three short lines, the first one biggest. */
  lines: string[];
  why: string;
  todo: string;
  /** When it starts and ends, in ms, when that is known. */
  from: number | null;
  to: number | null;
  /** For the small icon. */
  short: string;
  alert?: boolean;
};

const HOUR = 3_600_000;
type Span = { from: number; to: number; open: boolean };
/** The first stretch of hours that pass, letting a gap of up to two hours through. */
export function span(hours: Hour[], test: (h: Hour) => boolean): Span | null {
  const a = hours.findIndex(test);
  if (a < 0) return null;
  let z = a;
  for (let i = a + 1; i < hours.length && i - z < 4; i++)
    if (test(hours[i])) z = i;
  return {
    from: Date.parse(hours[a].start),
    to: Date.parse(hours[z].start) + HOUR,
    open: z === hours.length - 1,
  };
}

export type Clock = {
  hour(at: number): string;
  date(at: number): string;
  h(at: number): number;
};
export function clockIn(timeZone: string): Clock {
  const f = (o: Intl.DateTimeFormatOptions) => {
    const d = new Intl.DateTimeFormat("en-US", { timeZone, ...o });
    return (at: number) => d.format(at);
  };
  const read = f({ hour: "numeric", hourCycle: "h23" });
  const h = (at: number) => Number(read(at));
  const twelve = f({ hour: "numeric" });
  return {
    hour: (at) => (h(at) % 12 ? twelve(at) : h(at) ? "noon" : "midnight"),
    date: f({ dateStyle: "short" }),
    h,
  };
}

/** "until 6 PM", "by 9 PM", "tomorrow 10 AM", "all day". */
export function when(s: Span | null, now: number, c: Clock) {
  if (!s) return "today";
  if (s.from <= now)
    return !s.open
      ? `until ${c.hour(s.to)}`
      : c.h(now) < 12
        ? "all day"
        : "through tomorrow";
  const later = c.date(s.from) !== c.date(now) && c.h(s.from) >= 6;
  return `${later ? "tomorrow" : "by"} ${c.hour(s.from)}`;
}

const MOODS: [RegExp, Mood][] = [
  [/tstorm|severe|hail|tornado/, "storm"],
  [/snow|flurries|mix/, "snow"],
  [/sleet|freezing|cold/, "frost"],
  [/rain|drizzle/, "rain"],
  [/fog|haze|smoke|dust/, "fog"],
  [/wind/, "wind"],
  [/hot/, "heat"],
  [/-night|mostly-clear/, "night"],
  [/clear|sunny/, "clear"],
];
export const moodOf = (k: Kind): Mood =>
  /cloud/.test(k)
    ? "cloud"
    : (MOODS.find(([re]) => re.test(k))?.[1] ?? "cloud");
const SKY: [RegExp, string][] = [
  [/tstorm|severe|hail|tornado/, "storms"],
  [/chance-snow|flurries/, "flurries"],
  [/snow/, "snow"],
  [/sleet|mix/, "sleet"],
  [/freezing/, "ice"],
  [/drizzle/, "drizzle"],
  [/chance-rain/, "showers"],
  [/rain/, "rain"],
  [/fog/, "foggy"],
  [/haze/, "hazy"],
  [/smoke/, "smoky"],
  [/dust/, "dusty"],
  [/wind/, "windy"],
  [/partly/, "part cloudy"],
  [/cloud/, "cloudy"],
  [/hot|sunny|clear-day/, "sunny"],
];
export const skyWord = (k: Kind) =>
  SKY.find(([re]) => re.test(k))?.[1] ?? "clear";

const ALERTS: [RegExp, Mood][] = [
  [/tornado|thunder|severe/i, "storm"],
  [/flood|surge|rain/i, "rain"],
  [/snow|winter|blizzard|squall/i, "snow"],
  [/freez|frost|cold|chill|ice/i, "frost"],
  [/heat|fire|red flag/i, "heat"],
  [/fog|smoke|dust|air/i, "fog"],
  [/wind|gale|hurricane|tropical/i, "wind"],
];
/** The icon an alert wears in the list. */
const LOOKS_LIKE: Partial<Record<Mood, string>> = {
  storm: "Thunderstorms",
  rain: "Rain",
  snow: "Snow",
  frost: "Cold",
  heat: "Hot",
  fog: "Fog",
  wind: "Windy",
};
/** "Winter Storm Warning" as two or three lines that each read well. */
export function alertLines(event: string) {
  const w = event.toUpperCase().split(/\s+/);
  const last = w.pop()!;
  const head = w.join(" ");
  if (!head) return [last];
  if (head.length <= 14) return [head, last];
  const mid = w.reduce(
    (best, _, i) => {
      const gap = Math.abs(
        w.slice(0, i).join(" ").length - w.slice(i).join(" ").length,
      );
      return i && gap <= best[1] ? [i, gap] : best;
    },
    [1, 99],
  )[0];
  return [w.slice(0, mid).join(" "), w.slice(mid).join(" "), last];
}

const RAINY = /rain|shower|drizzle|thunder|t-storm/i;
const STORMY = /thunder|t-storm/i;
const SNOWY = /snow|flurr|blizzard/i;
const ICY = /freezing|sleet|\bice\b/i;

/** What the phone already knows, in the shape the Daily Brief's rules read. */
export function briefOf(
  w: WeatherBundle,
  now: number,
  more: Pick<Brief, "alerts" | "spc" | "aqi">,
): Brief {
  const date = new Intl.DateTimeFormat("en-CA", {
    timeZone: w.place.timeZone,
  }).format(now);
  return {
    place: w.place.label,
    timeZone: w.place.timeZone,
    date,
    ...dayParts(w.daily, date),
    rain: rainTiming(w.hourly),
    ...more,
  };
}

export function answers(
  b: Brief,
  all: Hour[],
  now: number,
  u: Units,
): Answer[] {
  const c = clockIn(b.timeZone);
  const hours = all
    .filter((h) => Date.parse(h.start) + HOUR > now)
    .slice(0, 24);
  if (!hours.length) return [];
  const deg = (f: number) => `${temp(f, u)}°`;
  const at = (s: Span | null) => when(s, now, c);
  const one = (iso: string | null): Span | null =>
    iso
      ? { from: Date.parse(iso), to: Date.parse(iso) + HOUR, open: false }
      : null;

  const say = (f: ForYou): Omit<Answer, "id" | "why" | "todo"> => {
    const on = (
      mood: Mood,
      big: string,
      s: Span | null,
      short: string,
      second = at(s),
    ) => ({
      mood,
      lines: [big, second],
      from: s?.from ?? null,
      to: s && !s.open ? s.to : null,
      short,
    });
    switch (f.kind) {
      case "alert": {
        const a = b.alerts[0];
        const ends = a.ends ? Date.parse(a.ends) : null;
        const mood = ALERTS.find(([re]) => re.test(a.event))?.[1] ?? "cloud";
        return {
          mood,
          lines: alertLines(a.event),
          from: now,
          to: ends,
          short: LOOKS_LIKE[mood] ?? "Cloudy",
          alert: true,
        };
      }
      case "severe":
      case "storms":
        return on(
          "storm",
          f.kind === "severe" ? "Severe storms" : "Storms",
          span(hours, (h) => STORMY.test(h.short)),
          "Thunderstorms",
        );
      case "snow": {
        const s = span(hours, (h) => SNOWY.test(h.short));
        const word = /heavy|blizzard/i.test(f.title)
          ? "Heavy snow"
          : hours.some((h) => /snow/i.test(h.short))
            ? "Snow"
            : "Flurries";
        return on("snow", word, s, "Snow");
      }
      case "ice":
        return on(
          "frost",
          "Ice",
          span(hours, (h) => ICY.test(h.short)),
          "Freezing Rain",
        );
      case "rain": {
        const s = span(
          hours,
          (h) => RAINY.test(h.short) && (h.pop ?? 100) >= 40,
        );
        const t = at(s);
        return on(
          "rain",
          "Rain",
          s,
          "Rain",
          b.rain.peakPop < 70 && s && s.from > now ? `maybe ${t}` : t,
        );
      }
      case "freeze":
        return on(
          "frost",
          f.title === "Hard freeze" ? "Hard freeze" : "Freeze",
          span(hours, (h) => h.temp <= 32),
          "Cold",
        );
      case "cold": {
        const low = hours.reduce((a, h) => (h.temp < a.temp ? h : a));
        return on(
          "frost",
          "Chilly",
          one(low.start),
          "Cold",
          `${deg(low.temp)} ${at(one(low.start))}`,
        );
      }
      case "heat": {
        const top = hours.reduce((a, h) => (h.temp > a.temp ? h : a));
        return on("heat", deg(top.temp), one(top.start), "Hot");
      }
      case "wind": {
        const top = hours.reduce((a, h) =>
          windMph(h.wind) > windMph(a.wind) ? h : a,
        );
        const s = one(top.start);
        return on(
          "wind",
          fmtWind(windMph(top.wind), u),
          s,
          "Windy",
          s && s.from <= now ? "wind right now" : `wind ${at(s)}`,
        );
      }
      case "air":
        return on("fog", "Bad air", null, "Smoke");
      case "swing": {
        const d = b.tomorrow!.high! - b.today!.high!;
        return on(
          "shift",
          `${delta(Math.abs(d), u)}° ${d < 0 ? "colder" : "warmer"}`,
          null,
          d < 0 ? "Cold" : "Hot",
          "tomorrow",
        );
      }
      case "fog":
        return on(
          "fog",
          "Fog",
          span(hours, (h) => /fog/i.test(h.short)),
          "Fog",
        );
      case "nice":
        return on(
          "clear",
          "Go outside",
          null,
          b.today?.short ?? "Sunny",
          `${deg(b.today?.high ?? hours[0].temp)} and ${skyWord(kindFor(b.today?.short ?? "", true))}`,
        );
    }
  };

  const day = clockIn(b.timeZone);
  const list: Answer[] = forYou(b, hours, () => "").map((f) => {
    const a = say(f);
    return {
      id: f.kind,
      ...a,
      lines: a.lines.map((l) => l.toUpperCase()),
      why: a.alert
        ? a.to
          ? `In effect until ${day.hour(a.to)}${day.date(a.to) === day.date(now) ? "" : `, ${new Intl.DateTimeFormat("en-US", { timeZone: b.timeZone, weekday: "long" }).format(a.to)}`}.`
          : "In effect now."
        : f.why,
      todo: f.todo,
    };
  });
  const h = hours[0];
  const k = kindFor(h.short, h.isDay);
  if (!list.length)
    list.push({
      id: "quiet",
      mood: moodOf(k),
      lines: ["QUIET", `${deg(h.temp)} and ${skyWord(k)}`.toUpperCase()],
      why: "Nothing in the next 24 hours needs your attention.",
      todo: "I'll say so here the moment that changes.",
      from: null,
      to: null,
      short: h.short,
    });
  return list;
}

/** "Starts in 3 h 20 min", "Ends in 45 min". */
export function countdown(a: Pick<Answer, "from" | "to">, now: number) {
  const left = (ms: number) => {
    const m = Math.max(1, Math.round(ms / 60_000));
    const h = Math.floor(m / 60);
    return h >= 24
      ? `${Math.round(h / 24)} ${Math.round(h / 24) === 1 ? "day" : "days"}`
      : [h && `${h} h`, m % 60 && `${m % 60} min`].filter(Boolean).join(" ");
  };
  if (a.from && a.from > now) return `Starts in ${left(a.from - now)}`;
  if (a.from && a.to && a.to > now) return `Ends in ${left(a.to - now)}`;
  return null;
}
