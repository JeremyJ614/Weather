import type { Period } from "@/lib/weather/types";

/**
 * Owner W1: what Andrea's picture and clip show. Today's temperatures through the day, rain and
 * storm chances for today and the week, and today's SPC tornado, hail and wind chances at her spot.
 */
export type Sky = "storm" | "rain" | "snow" | "sun" | "cloud" | "night";
export type HerDay = {
  name: string;
  hi: number | null;
  lo: number | null;
  rain: number;
  storm: number;
  sky: Sky;
  short: string;
};
export type HerCard = {
  name: string;
  place: string;
  date: string;
  timeZone: string;
  today: HerDay;
  /** The next 18 hours: temperature and rain chance, with the local hour label. */
  hours: { t: number; pop: number; label: string }[];
  week: HerDay[];
  spc: {
    cat: string | null;
    torn: number;
    hail: number;
    wind: number;
    sigTorn: boolean;
    sigHail: boolean;
  };
};

export const thunder = (s: string) => /thunder|t-storm|tstm/i.test(s);
export function skyOf(short: string, isDay = true): Sky {
  if (thunder(short)) return "storm";
  if (/snow|sleet|flurr|ice|freez|wintry/i.test(short)) return "snow";
  if (/rain|shower|drizzle/i.test(short)) return "rain";
  if (/sun|clear/i.test(short)) return isDay ? "sun" : "night";
  return "cloud";
}

const RANK: Record<Sky, number> = {
  sun: 0,
  night: 0,
  cloud: 1,
  rain: 2,
  snow: 3,
  storm: 4,
};

/** Day/night NWS periods → one row per local date (hi from the day, lo from the night after). */
export function weekOf(periods: Period[]): HerDay[] {
  const out: HerDay[] = [];
  for (const p of periods) {
    const date = p.start.slice(0, 10);
    let d = out.find((x) => (x as HerDay & { date?: string }).date === date) as
      (HerDay & { date: string }) | undefined;
    if (!d) {
      const name = new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", {
        weekday: "short",
        timeZone: "UTC",
      });
      d = {
        date,
        name,
        hi: null,
        lo: null,
        rain: 0,
        storm: 0,
        sky: skyOf(p.short, p.isDay),
        short: p.short,
      };
      out.push(d);
    }
    const pop = p.pop ?? 0;
    if (p.isDay) {
      d.hi = p.temp;
      d.short = p.short;
    } else d.lo = p.temp;
    // The day's icon is its daytime sky, unless the night is likely wetter or stormier.
    const k = skyOf(p.short, true);
    if (
      p.isDay
        ? RANK[k] > RANK[d.sky] || d.sky === "night" || !d.hi
        : pop >= 40 && RANK[k] > RANK[d.sky]
    )
      d.sky = k;
    d.rain = Math.max(d.rain, pop);
    if (thunder(p.short) || thunder(p.detail)) d.storm = Math.max(d.storm, pop);
  }
  return out
    .map(({ ...d }) => {
      delete (d as { date?: string }).date;
      return d;
    })
    .slice(0, 7);
}

/** Settings: her name, her place and how the message is signed. */
export type HerConfig = {
  name: string;
  place: string;
  lat: number | null;
  lon: number | null;
  signoff: string;
};

const CAT_TEXT: Record<string, string> = {
  TSTM: "a few thunderstorms possible",
  MRGL: "Marginal severe risk (1 of 5)",
  SLGT: "Slight severe risk (2 of 5)",
  ENH: "Enhanced severe risk (3 of 5)",
  MDT: "Moderate severe risk (4 of 5)",
  HIGH: "High severe risk (5 of 5)",
};

/** The same forecast as plain text, to paste into a message. Pure, so it is tested. */
export function herText(d: HerCard, signoff: string): string {
  const t = d.today,
    s = d.spc;
  const lines = [
    `Good morning${d.name ? `, ${d.name}` : ""}! Here's your weather for ${d.place}:`,
    "",
    `🌡️ Today: ${t.short || "—"}, high ${t.hi ?? "–"}° / low ${t.lo ?? "–"}°`,
    `☔ Rain ${t.rain}% · ⛈️ Storms ${t.storm}%`,
    `🌪️ Tornado ${s.torn}%${s.sigTorn ? " (strong tornadoes possible)" : ""} · 🧊 Hail ${s.hail}%${s.sigHail ? " (2 in.+ possible)" : ""}`,
    s.cat
      ? `⚠️ SPC: ${CAT_TEXT[s.cat] ?? s.cat} today`
      : "✅ No severe weather risk today",
    "",
    "📅 This week:",
    ...d.week
      .slice(1, 7)
      .map(
        (y) =>
          `${y.name}: ${y.hi ?? "–"}°/${y.lo ?? "–"}° · rain ${y.rain}%${y.storm ? ` · storms ${y.storm}%` : ""}`,
      ),
    "",
    `Love you! ❤️ ${signoff.trim() || "Your Weather man"}`,
  ];
  return lines.join("\n");
}
