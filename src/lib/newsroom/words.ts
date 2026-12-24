import type { WeatherBundle } from "@/lib/weather/types";
import {
  amountOf,
  daysOf,
  gustOf,
  hourName,
  kindOf,
  partOf,
  RISKS,
  riskOf,
  weekday,
  wetSpells,
  type Day,
  type Fact,
} from "./story";

/**
 * The script (Newsroom 9.1): what a forecaster would say over each board, written from the same
 * numbers the board shows. Short sentences, made to be said out loud. Everything can be rewritten
 * by hand; this is the first draft.
 */

/** "mid 60s", the way people say a temperature. */
export function around(t: number) {
  if (t < 10 && t >= 0) return "single digits";
  if (t < 0) return `${Math.abs(Math.round(t))} below zero`;
  if (t >= 100) return `${Math.round(t)}`;
  const ten = Math.floor(t / 10) * 10;
  const r = t - ten;
  return `${r <= 3 ? "low" : r <= 6 ? "mid" : "upper"} ${ten === 10 ? "teens" : `${ten}s`}`;
}
const lower = (s: string) =>
  s
    .toLowerCase()
    .replace(/\bt-storms?\b/g, "thunderstorms")
    .replace(
      /\b(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/g,
      (d) => d.replace(/^./, (c) => c.toUpperCase()),
    );
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** The sky of a day as part of a sentence. */
function sky(short: string) {
  const s = lower(short)
    .replace(/\bthen\b.*/, "")
    .replace(/slight chance (of )?/, "a slight chance of ")
    .replace(/(^|[^a-z])chance (?:of )?/, "$1a chance of ")
    .replace(/a slight a chance of/, "a slight chance of")
    .replace(/ and patchy.*/, "")
    .replace(/(.*) likely$/, "$1 likely")
    .trim();
  return s;
}
/** "a 60 percent chance of light rain", said once. */
function odds(d: Day) {
  const what = sky(d.short)
    .replace(/^an? (slight )?chance of /, "")
    .replace(/^(isolated|scattered) /, "")
    .replace(/ likely$/, "");
  const [an, n] = [/^(8|11|18)/.test(String(d.pop)) ? "an" : "a", d.pop];
  return n >= 90
    ? `${what}, just about certain`
    : `${an} ${n} percent chance of ${what}`;
}
/** A spotter's "2 S Glenwood, MD", the way it is said: "2 miles south of Glenwood". */
export function nearSaid(city: string) {
  const m = /^(\d+(?:\.\d+)?)\s+([NSEW]{1,3})\s+(.+)$/.exec(city);
  if (!m) return `in ${city}`;
  const way = { N: "north", S: "south", E: "east", W: "west" } as Record<
    string,
    string
  >;
  const d = m[2].length === 3 ? m[2].slice(1) : m[2];
  const miles = +m[1] === 1 ? "1 mile" : `${+m[1]} miles`;
  return `${miles} ${[...d].map((c) => way[c]).join("")} of ${m[3]}`;
}
export const seconds = (text: string, wpm = 150) =>
  (text.split(/\s+/).filter(Boolean).length / wpm) * 60;

const greet = (hour: number) =>
  hour < 4 || hour >= 17
    ? "Good evening"
    : hour < 12
      ? "Good morning"
      : "Good afternoon";

export function hello(o: {
  who: string;
  place: string;
  hour: number;
  fact?: Fact;
  show?: string;
}) {
  const me = o.who ? `, I'm ${o.who}` : "";
  const lead = o.fact ? ` ${leadOf(o.fact)}` : "";
  return `${greet(o.hour)}${me}${o.show ? ` with ${o.show}` : ""}.${lead} Here's your ${o.place} forecast.`;
}
/** The presenter alone on screen, before the first map. */
export const talk = (o: { fact?: Fact }) =>
  `Thanks for being here. ${o.fact ? leadOf(o.fact) : "Let's get you ready for the days ahead."}`;
function leadOf(f: Fact) {
  if (f.id.startsWith("alert"))
    return `We start with a ${f.big} ${f.label}. It's ${f.line.charAt(0).toLowerCase()}${f.line.slice(1)}`;
  if (f.id.startsWith("spc"))
    return `We're watching for severe storms. We have a ${lower(f.label.split(" risk")[0])} risk, ${f.line}`;
  if (f.id === "wet") return `${f.line}`;
  if (f.id === "change")
    return `Big change on the way: ${f.big.replace("°", " degrees")} ${lower(f.label)}.`;
  if (f.id === "freeze")
    return `It's going to be a cold one, down to ${f.big.replace("°", "")} degrees.`;
  if (f.id === "heat")
    return `The heat is the story, with a high of ${f.big.replace("°", "")}.`;
  if (f.id === "gust")
    return `Hang on to your hat: wind gusts to ${f.big} miles an hour.`;
  if (f.id === "dry") return `We've got ${f.big} dry days in a row coming up.`;
  return "It's a quiet one out there.";
}
export function headline(facts: Fact[]) {
  const three = facts.slice(0, 3);
  const say = (f: Fact) =>
    f.id.startsWith("alert")
      ? `A ${f.big} ${f.label} is ${f.line.charAt(0).toLowerCase()}${f.line.slice(1)}`
      : f.id === "wet"
        ? `${f.line} The chance peaks at ${f.big.replace("%", " percent")}.`
        : f.id === "change"
          ? `${f.line.replace(/°/g, "")} That's ${f.big.replace("°", " degrees")} ${lower(f.label.split(" ")[0])}.`
          : f.id === "freeze"
            ? `${cap(lower(f.label))}, down to ${f.big.replace("°", "")}. ${f.line}`
            : f.id === "gust"
              ? `Winds will gust to ${f.big} miles an hour ${lower(f.label.replace(/^mph gusts /, ""))}.`
              : f.id === "dry"
                ? `${f.big} dry days in a row, ${lower(f.line)}`.replace(
                    /^./,
                    (c) => c.toUpperCase(),
                  )
                : f.id === "best"
                  ? `Pick of the week: ${f.label.split(":")[0]}, with a high of ${f.big.replace("°", "")}.`
                  : `${f.label}: ${f.big}. ${f.line}`;
  return `Here's what matters most. ${three.map(say).join(" ")}`;
}
export function rightNow(o: {
  place: string;
  temp: number | null;
  feels: number | null;
  wind: number | null;
  gust: number | null;
  warm?: { name: string; temp: number };
  cool?: { name: string; temp: number };
}) {
  const out: string[] = [];
  if (o.temp !== null)
    out.push(
      `Right now it's ${o.temp} degrees in ${o.place}${
        o.feels !== null && Math.abs(o.feels - o.temp) >= 4
          ? `, but it feels like ${o.feels}`
          : ""
      }.`,
    );
  if (o.gust !== null && o.gust >= 20)
    out.push(`The wind is gusting to ${o.gust}.`);
  if (o.warm && o.cool && o.warm.temp - o.cool.temp >= 5)
    out.push(
      `It runs from ${o.cool.temp} in ${o.cool.name} to ${o.warm.temp} in ${o.warm.name}.`,
    );
  return out.join(" ") || `Here's a look at conditions around ${o.place}.`;
}
export function rainTalk(wx: WeatherBundle) {
  const today = daysOf(wx.daily)[0]?.date ?? "";
  const spell = wetSpells(wx.hourly.slice(0, 48))[0];
  if (!spell) return "";
  const kind = kindOf(spell.peak.short);
  const word =
    kind === "storm"
      ? "Storms are"
      : kind === "snow"
        ? "Snow is"
        : kind === "ice"
          ? "Ice is"
          : "Rain is";
  const now = wx.hourly.indexOf(spell.from) <= 1;
  const end = spell.to
    ? ` It should wind down by about ${hourName(spell.to.start)}${spell.to.start.slice(0, 10) === today ? "" : ` ${weekday(spell.to.start.slice(0, 10))}`}.`
    : "";
  return `${word} most likely ${now ? "right now" : partOf(spell.peak.start, today)}.${end}`;
}
export function radar(o: {
  wx?: WeatherBundle;
  wet: boolean;
  wintry: boolean;
  area: string;
}) {
  if (!o.wet)
    return `Radar is quiet across ${o.area}. No rain to track right now.`;
  return `Here's the last hour on radar. ${o.wintry ? "Blue is snow, pink is a mix or ice, and green and yellow are rain." : "The yellows and reds are the heaviest rain."} ${o.wx ? rainTalk(o.wx) : ""}`.trim();
}
export function severe(o: {
  day: number;
  here: string | null;
  top: number;
  place: string;
}) {
  const when =
    o.day === 1 ? "today" : o.day === 2 ? "tomorrow" : "the day after tomorrow";
  const r = riskOf(o.here);
  if (o.top < 1)
    return `No severe storms are expected ${when} anywhere on this map.`;
  if (r >= 1)
    return `The Storm Prediction Center has ${o.place} under a ${lower(RISKS[r])} risk ${when}. That's a level ${r} out of 5.${r >= 3 ? " Know where you'd take shelter, and keep your phone charged and loud." : " Have more than one way to get warnings."}`;
  return `The severe weather risk ${when} stays away from ${o.place}. The highest risk on the map is ${lower(RISKS[o.top])}, a level ${o.top} out of 5.`;
}
export function future(o: {
  wx?: WeatherBundle;
  wintry: boolean;
  hours: number;
}) {
  const talk = o.wx ? rainTalk(o.wx) : "";
  return `Let's put the next ${o.hours} hours in motion. ${o.wintry ? "Watch for the change to blue: that's where rain turns to snow." : "This is what radar should look like, hour by hour."} ${talk}`.trim();
}
export function temps(o: {
  which: "high" | "low" | "feels";
  when: string;
  place: string;
  here: number | null;
  most?: { name: string; v: number };
  least?: { name: string; v: number };
}) {
  const lead =
    o.which === "high"
      ? "Highs"
      : o.which === "low"
        ? "Lows"
        : "How it will feel";
  const here =
    o.here !== null
      ? o.which === "feels"
        ? ` In ${o.place} it will feel like ${Math.round(o.here)}.`
        : ` ${o.place} ${o.which === "high" ? "tops out near" : "drops to about"} ${Math.round(o.here)}.`
      : "";
  const spread =
    o.most && o.least && o.most.v - o.least.v >= 6
      ? ` It ranges from the ${around(o.least.v)} in ${o.least.name} to the ${around(o.most.v)} in ${o.most.name}.`
      : "";
  return `${lead} for ${o.when}.${here}${spread}`;
}
const PARTS = ["", " and a quarter", " and a half", " and three quarters"];
/** An amount the way people say it out loud. */
export function inchesSaid(v: number, kind: "rain" | "snow") {
  if (kind === "snow") {
    const n = Math.round(v);
    return v < 0.5
      ? "a dusting"
      : v < 0.95
        ? "less than an inch"
        : n === 1
          ? "about an inch"
          : `about ${n} inches`;
  }
  if (v < 0.1) return "less than a tenth of an inch";
  if (v < 0.19) return "about a tenth of an inch";
  if (v < 0.375) return "about a quarter inch";
  if (v < 0.625) return "about half an inch";
  if (v < 0.875) return "about three quarters of an inch";
  const q = Math.round(v * 4);
  const n = Math.floor(q / 4);
  return n === 1
    ? `about an inch${PARTS[q % 4]}`
    : `about ${n}${PARTS[q % 4]} inches`;
}
export function total(o: {
  kind: "rain" | "snow";
  when: string;
  place: string;
  here: number | null;
  most?: { name: string; v: number };
}) {
  const n = o.here ?? 0;
  const [least, worth] = o.kind === "rain" ? [0.01, 0.25] : [0.1, 0.5];
  const lead =
    n < least
      ? `${o.place} stays ${o.kind === "rain" ? "dry" : "free of snow"} ${o.when}.`
      : `Add it all up ${o.when}, and ${o.place} gets ${inchesSaid(n, o.kind)} of ${o.kind}.`;
  return `${lead}${
    o.most && o.most.v > Math.max(n * 1.4, worth)
      ? ` The most falls near ${o.most.name}, with ${inchesSaid(o.most.v, o.kind)}.`
      : ""
  }`;
}
export function wind(o: {
  when: string;
  place: string;
  here: number | null;
  most?: { name: string; v: number };
}) {
  const n = Math.round(o.here ?? 0);
  return `${n >= 30 ? "It will be windy" : n >= 20 ? "It will be breezy" : "Winds stay light"} ${o.when}, with gusts near ${n} miles an hour in ${o.place}.${
    o.most && o.most.v >= n + 8
      ? ` Around ${o.most.name}, gusts could reach ${Math.round(o.most.v)}.`
      : ""
  }${n >= 45 ? " That's strong enough to knock out power, so charge up now." : ""}`;
}
export function alerts(o: {
  place: string;
  here: { event: string; until: string }[];
  count: number;
}) {
  if (o.here.length) {
    const [a, b] = o.here;
    return `${o.place} is under a ${a.event}${a.until ? ` until ${a.until}` : ""}.${b ? ` There's also a ${b.event}.` : ""}${/tornado warning/i.test(a.event) ? " If you're in the warned area, get to the lowest floor now, away from windows." : ""}`;
  }
  return o.count
    ? `Nothing is in effect for ${o.place}, but there are alerts nearby. Here's where.`
    : `No watches, warnings or advisories are in effect here.`;
}
export function hours(wx: WeatherBundle) {
  const h = wx.hourly.slice(0, 24);
  const today = daysOf(wx.daily)[0]?.date ?? "";
  const top = h.reduce((a, b) => (b.temp > a.temp ? b : a), h[0]);
  const low = h.reduce((a, b) => (b.temp < a.temp ? b : a), h[0]);
  const talk = rainTalk({ ...wx, hourly: h });
  const [first, second] =
    h.indexOf(top) < h.indexOf(low) ? [top, low] : [low, top];
  const say = (x: typeof top) =>
    `${x === top ? "the warmest" : "the coolest"} we get is ${x.temp} at ${hourName(x.start)}${x.start.slice(0, 10) === today ? "" : ` ${partOf(x.start, today).startsWith("tomorrow") ? "tomorrow" : ""}`}`.trimEnd();
  return `Hour by hour, ${say(first)}, and ${say(second)}. ${talk}`.trim();
}
/** Days in a row that are alike are said together. */
export function week(wx: WeatherBundle) {
  const days = daysOf(wx.daily).slice(0, 7);
  const out: string[] = [];
  const wet = (d: Day) => d.pop >= 40;
  let i = 0;
  while (i < days.length) {
    const d = days[i];
    let j = i;
    while (
      i > 0 &&
      j + 1 < days.length &&
      wet(days[j + 1]) === wet(d) &&
      !wet(d) &&
      days[j + 1].hi !== null &&
      d.hi !== null &&
      Math.abs(days[j + 1].hi! - d.hi) <= 6
    )
      j++;
    const hi = d.hi !== null ? `high ${d.hi}` : `low ${d.lo}`;
    if (j > i)
      out.push(
        `${d.name}${j === i + 1 ? " and " : " through "}${days[j].name} ${j === i + 1 ? "stay" : "stays"} dry, with highs in the ${around((d.hi! + days[j].hi!) / 2)}.`,
      );
    else
      out.push(
        wet(d)
          ? `${d.name}, ${odds(d)}, ${hi}.`
          : `${d.name}, ${sky(d.short)}, ${hi}.`,
      );
    i = j + 1;
  }
  return `And here's the seven day. ${out.join(" ")}`;
}
export function detail(wx: WeatherBundle) {
  const d = daysOf(wx.daily)[0];
  const amount = d ? amountOf(d.detail) : null;
  const gust = d ? gustOf(d.detail) : null;
  return { amount, gust };
}
export function bye(o: { who: string; site: string; best?: Fact }) {
  return `That's your forecast.${o.best ? ` ${o.best.label.split(":")[0]} looks like the pick of the week.` : ""} Stay with us for updates${o.site ? `, and find more at ${o.site}` : ""}.${o.who ? ` I'm ${o.who}.` : ""}`;
}
