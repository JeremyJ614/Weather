import type { Hour, Period, WeatherBundle } from "@/lib/weather/types";

/**
 * Reads a forecast the way a forecaster would (Newsroom 9.1): the days in a row, when the rain
 * comes and goes, and the few things today that matter most. Pure, so the boards, the desk and the
 * script all say the same.
 */
export type Day = {
  /** YYYY-MM-DD where the show is. */
  date: string;
  name: string;
  /** "Fri", or "Today". */
  tag: string;
  hi: number | null;
  lo: number | null;
  pop: number;
  short: string;
  detail: string;
  night: string;
};
const dateOf = (iso: string) => iso.slice(0, 10);
const WEEK = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];
export const weekday = (date: string) =>
  WEEK[new Date(`${date}T12:00:00Z`).getUTCDay()];

/** Day and night periods joined into days, today first. */
export function daysOf(daily: Period[]): Day[] {
  const by = new Map<string, Period[]>();
  daily.forEach((p, i) => {
    // The hours after midnight belong to the evening before.
    const early = !p.isDay && +p.start.slice(11, 13) < 6;
    const d = new Date(`${dateOf(p.start)}T12:00:00Z`);
    if (early) d.setUTCDate(d.getUTCDate() - 1);
    const key = d.toISOString().slice(0, 10);
    by.set(key, [...(by.get(key) ?? []), daily[i]]);
  });
  return [...by].map(([date, ps], i) => {
    const day = ps.filter((p) => p.isDay).at(-1);
    const night = ps.find((p) => !p.isDay);
    const lead = day ?? night!;
    return {
      date,
      name: i ? weekday(date) : day ? "Today" : "Tonight",
      tag: i ? weekday(date).slice(0, 3) : day ? "Today" : "Tonight",
      hi: day?.temp ?? null,
      lo: night?.temp ?? null,
      pop: Math.max(day?.pop ?? 0, day ? 0 : (night?.pop ?? 0)),
      short: lead.short,
      detail: lead.detail,
      night: night?.short ?? "",
    };
  });
}

/** "4 PM", "noon", "midnight", from an hour's own clock. */
export function hourName(iso: string) {
  const h = +iso.slice(11, 13);
  if (h === 0) return "midnight";
  if (h === 12) return "noon";
  return `${h % 12 || 12} ${h < 12 ? "AM" : "PM"}`;
}
/** "this afternoon", "tomorrow morning", "Friday evening". */
export function partOf(iso: string, today: string) {
  const h = +iso.slice(11, 13);
  const part =
    h < 5
      ? "overnight"
      : h < 12
        ? "morning"
        : h < 17
          ? "afternoon"
          : h < 21
            ? "evening"
            : "night";
  const date = dateOf(iso);
  const next = new Date(`${today}T12:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  if (date === today)
    return part === "night" || part === "overnight"
      ? "tonight"
      : `this ${part}`;
  if (date === next.toISOString().slice(0, 10))
    return part === "overnight" ? "overnight" : `tomorrow ${part}`;
  return part === "overnight"
    ? `early ${weekday(date)}`
    : `${weekday(date)} ${part}`;
}

export type Spell = {
  from: Hour;
  /** The first dry hour after it; none when it goes on past the list. */
  to: Hour | null;
  peak: Hour;
  hours: number;
};
/** When it is wet: hours in a row at `least` percent or more, short breaks and all. */
export function wetSpells(hourly: Hour[], least = 50): Spell[] {
  const out: Spell[] = [];
  let start = -1;
  let last = -1;
  const close = () => {
    if (start < 0) return;
    const span = hourly.slice(start, last + 1);
    out.push({
      from: hourly[start],
      to: hourly[last + 1] ?? null,
      peak: span.reduce((a, b) => ((b.pop ?? 0) > (a.pop ?? 0) ? b : a)),
      hours: span.length,
    });
    start = -1;
  };
  hourly.forEach((h, i) => {
    if ((h.pop ?? 0) >= least) {
      if (start < 0) start = i;
      last = i;
    } else if (start >= 0 && i - last > 2) close();
  });
  close();
  return out;
}

export type Kind =
  "storm" | "snow" | "ice" | "rain" | "fog" | "wind" | "sun" | "cloud";
export function kindOf(short: string): Kind {
  const s = short.toLowerCase();
  if (/thunder|t-?storm/.test(s)) return "storm";
  if (/freezing|sleet|wintry|\bice\b/.test(s)) return "ice";
  if (/snow|flurr|blizzard/.test(s)) return "snow";
  if (/rain|shower|drizzle/.test(s)) return "rain";
  if (/fog|haze|smoke/.test(s)) return "fog";
  if (/wind|breez|blust/.test(s)) return "wind";
  if (/cloudy|overcast/.test(s) && !/partly/.test(s)) return "cloud";
  return "sun";
}
/** The picture that goes with an alert's name. */
export function alertKind(event: string): Kind {
  const s = event.toLowerCase();
  if (/tornado|thunder|hurricane|tropical/.test(s)) return "storm";
  if (/ice|freezing/.test(s)) return "ice";
  if (/winter|snow|blizzard|squall|cold|freeze|frost|chill|avalanche/.test(s))
    return "snow";
  if (/flood|rain|hydro/.test(s)) return "rain";
  if (/wind|gale|red flag|fire|dust|blowing|surf|rip/.test(s)) return "wind";
  if (/fog|smoke|air/.test(s)) return "fog";
  return /heat/.test(s) ? "sun" : "cloud";
}
const WET: Record<string, string> = {
  storm: "Storms",
  snow: "Snow",
  ice: "Ice",
  rain: "Rain",
};
/** The strongest gust a forecast's words name, in mph. */
export const gustOf = (detail: string) => {
  const m = /gusts? (?:as high as|up to|to|of)\s*(?:around\s*)?(\d+)/i.exec(
    detail,
  );
  return m ? +m[1] : null;
};
/** "a quarter to a half inch" out of a forecast's words. */
export const amountOf = (detail: string) =>
  /(?:rainfall|snow|ice|precipitation|sleet)[^.]*?(?:amounts?|accumulation)[^.]*?((?:less than|around|between|of|up to)[^.]*?(?:inch(?:es)?|feet|foot))/i
    .exec(detail)?.[1]
    ?.trim() ?? null;

export type Tone = "danger" | "wet" | "cold" | "warm" | "wind" | "calm";
export type Fact = {
  id: string;
  tone: Tone;
  kind: Kind;
  /** The sky that goes with it, in the forecast's own words. */
  sky?: { short: string; day: boolean };
  /** The number or word that fills the card. */
  big: string;
  label: string;
  line: string;
  weight: number;
};
export const RISKS = [
  "Thunderstorms",
  "Marginal",
  "Slight",
  "Enhanced",
  "Moderate",
  "High",
];
/** What an outlook's words stand for, 0 (plain thunderstorms) to 5. */
export const riskOf = (cat: string | null) => {
  if (!cat) return -1;
  const i = ["TSTM", "MRGL", "SLGT", "ENH", "MDT", "HIGH"].indexOf(cat);
  return i >= 0
    ? i
    : RISKS.findIndex((r) => cat.toLowerCase().startsWith(r.toLowerCase()));
};

const until = (iso: string, today: string) => {
  const h = hourName(iso);
  const d = dateOf(iso);
  return d === today ? h : `${h} ${weekday(d)}`;
};

/** The most important first; always at least three. */
export function factsOf(o: {
  wx: WeatherBundle;
  alerts?: { event: string; expires: string; severity: string }[];
  spc?: { day: number; cat: string | null }[];
}): Fact[] {
  const { hourly } = o.wx;
  const days = daysOf(o.wx.daily);
  const today = days[0]?.date ?? "";
  const out: Fact[] = [];
  const seen = new Set<string>();
  for (const a of o.alerts ?? []) {
    if (seen.has(a.event)) continue;
    seen.add(a.event);
    const warning = /warning/i.test(a.event);
    const urgent =
      /tornado|severe thunder|flash flood|hurricane|extreme wind/i.test(
        a.event,
      );
    out.push({
      id: `alert-${a.event}`,
      tone: "danger",
      kind: alertKind(a.event),
      big: a.event.replace(/ (Warning|Watch|Advisory|Statement)$/i, ""),
      label:
        /(Warning|Watch|Advisory|Statement)$/i.exec(a.event)?.[1] ?? "Alert",
      line: a.expires
        ? `In effect until ${until(a.expires, today)}.`
        : "In effect now.",
      weight:
        (urgent ? 100 : warning ? 86 : /watch/i.test(a.event) ? 76 : 66) -
        out.length,
    });
  }
  for (const d of (o.spc ?? []).slice(0, 3)) {
    const r = riskOf(d.cat);
    if (r < 1) continue;
    const when = days[d.day - 1]?.name ?? "";
    out.push({
      id: `spc-${d.day}`,
      tone: "danger",
      kind: "storm",
      big: `Level ${r}`,
      label: `${RISKS[r]} risk, ${when}`,
      line: `${r} on a scale of 5 for severe storms ${when === "Today" || when === "Tonight" ? when.toLowerCase() : `on ${when}`}.`,
      weight: 60 + r * 8 - d.day * 5,
    });
  }
  const spells = wetSpells(hourly.slice(0, 60));
  const wet = spells[0];
  if (wet) {
    const kind = kindOf(wet.peak.short);
    const word = WET[kind] ?? "Rain";
    const now = hourly.indexOf(wet.from) <= 1;
    const end = wet.to ? until(wet.to.start, today) : null;
    out.push({
      id: "wet",
      tone: kind === "snow" || kind === "ice" ? "cold" : "wet",
      kind,
      big: `${wet.peak.pop}%`,
      label: `${word} ${partOf(wet.peak.start, today)}`,
      line: now
        ? end
          ? `${word} until about ${end}.`
          : `${word} through the next two days.`
        : `${word} from about ${until(wet.from.start, today)}${end ? ` to ${end}` : " on"}.`,
      weight:
        (kind === "ice"
          ? 82
          : kind === "snow"
            ? 78
            : kind === "storm"
              ? 66
              : 50) +
        (wet.peak.pop ?? 0) / 12 -
        hourly.indexOf(wet.from) / 4,
    });
  }
  const a = days.find((d) => d.hi !== null);
  const at = a ? days.indexOf(a) : -1;
  const next = at >= 0 ? days[at + 1] : undefined;
  if (a?.hi != null && next?.hi != null && Math.abs(next.hi - a.hi) >= 8) {
    const by = Math.abs(next.hi - a.hi);
    const up = next.hi > a.hi;
    out.push({
      id: "change",
      tone: up ? "warm" : "cold",
      kind: up ? "sun" : "cloud",
      sky: { short: next.short, day: true },
      big: `${by}°`,
      label: `${up ? "Warmer" : "Colder"} ${at ? `by ${next.name}` : "tomorrow"}`,
      line: `From ${a.hi}° to ${next.hi}° in a day.`,
      weight: 30 + by * 1.6,
    });
  }
  const lows = days.slice(0, 3).filter((d) => d.lo !== null);
  const least = lows.reduce<Day | null>(
    (m, d) => (!m || d.lo! < m.lo! ? d : m),
    null,
  );
  // The first hard freeze is the news, unless a later night is a lot colder.
  const first = lows.find((d) => d.lo! <= 28) ?? lows.find((d) => d.lo! <= 32);
  const cold = first && least && first.lo! - least.lo! < 6 ? first : least;
  if (cold && cold.lo! <= 32)
    out.push({
      id: "freeze",
      tone: "cold",
      kind: "cloud",
      sky: { short: cold.night || "clear", day: false },
      big: `${cold.lo}°`,
      label: `${cold.lo! <= 20 ? "Bitter cold" : cold.lo! <= 28 ? "Hard freeze" : "Freeze"} ${cold === days[0] ? "tonight" : `${cold.name} night`}`,
      line: "Protect pipes, pets and plants.",
      weight: 34 + (32 - cold.lo!) * 1.2,
    });
  const hot = days
    .slice(0, 3)
    .reduce<Day | null>(
      (m, d) => (d.hi !== null && (!m || d.hi > m.hi!) ? d : m),
      null,
    );
  if (hot && hot.hi! >= 92)
    out.push({
      id: "heat",
      tone: "warm",
      kind: "sun",
      big: `${hot.hi}°`,
      label: `Hot ${hot === days[0] ? "today" : hot.name}`,
      line: "Take breaks in the shade and drink water.",
      weight: 34 + (hot.hi! - 92) * 3,
    });
  let gust = 0;
  let windy: Day | null = null;
  for (const d of days.slice(0, 2)) {
    const g = gustOf(d.detail) ?? 0;
    if (g > gust) [gust, windy] = [g, d];
  }
  if (windy && gust >= 25)
    out.push({
      id: "gust",
      tone: "wind",
      kind: "wind",
      big: `${gust}`,
      label: `mph gusts ${windy === days[0] ? "today" : windy.name}`,
      line:
        gust >= 45
          ? "Strong enough to bring down limbs."
          : "Hold on to the trash cans.",
      weight: 24 + gust,
    });
  // The next stretch without rain.
  let run: Day[] = [];
  for (const d of days.slice(wet ? 1 : 0)) {
    if (d.pop < 25) run.push(d);
    else if (run.length >= 2) break;
    else run = [];
  }
  if (run.length >= 2)
    out.push({
      id: "dry",
      tone: "calm",
      kind: "sun",
      big: `${run.length}`,
      label: "Dry days in a row",
      line: `${run[0].name} through ${run.at(-1)!.name}.`,
      weight: 18 + run.length,
    });
  const best = days
    .slice(0, 7)
    .filter((d) => d.hi !== null && d.pop < 25)
    .sort((x, y) => Math.abs(x.hi! - 74) - Math.abs(y.hi! - 74))[0];
  if (best)
    out.push({
      id: "best",
      tone: "calm",
      kind: kindOf(best.short),
      big: `${best.hi}°`,
      label: `${best.name}: pick of the week`,
      line: `${best.short}.`,
      weight: 12,
    });
  const d0 = days.find((d) => d.hi !== null);
  if (d0)
    out.push({
      id: "today",
      tone: "calm",
      kind: kindOf(d0.short),
      big: `${d0.hi}°`,
      label: `High ${d0.name === "Today" ? "today" : d0.name}`,
      line: `${d0.short}.`,
      weight: 10,
    });
  return out.sort((x, y) => y.weight - x.weight);
}
