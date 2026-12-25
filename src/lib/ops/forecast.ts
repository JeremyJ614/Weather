/**
 * When a free limit runs out at today's pace (upgrade 11.2, zzw7a:3). Pure, so it is tested
 * alone; the admin page and the daily watchdog both read it.
 */
export type Point = { day: string; v: number };
export type Outlook = {
  /** The latest reading. */
  now: number;
  /** Usual change a day. */
  pace: number;
  /** Days until the limit, null when it isn't coming. */
  days: number | null;
};

const DAY = 864e5;
const at = (day: string) => Date.parse(`${day}T12:00:00Z`);
const middle = (a: number[]) => {
  const s = [...a].sort((x, y) => x - y);
  const m = s.length >> 1;
  return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : 0;
};

/**
 * The usual change per day: the middle of every slope between two days (Theil-Sen), so a clean-up
 * or one odd day doesn't swing the date.
 */
export function pace(points: Point[], last = 30): number {
  const p = points.slice(-last);
  const slopes: number[] = [];
  for (let i = 0; i < p.length; i++)
    for (let j = i + 1; j < p.length; j++) {
      const d = (at(p[j].day) - at(p[i].day)) / DAY;
      if (d > 0) slopes.push((p[j].v - p[i].v) / d);
    }
  return middle(slopes);
}

/** Something that only fills up: a database, a pile of files. Points run oldest to newest. */
export function fills(points: Point[], limit: number, last = 30): Outlook {
  const now = points.at(-1)?.v ?? 0;
  const p = points.length > 2 ? pace(points, last) : 0;
  const left = limit - now;
  return {
    now,
    pace: p,
    days: left <= 0 ? 0 : p > 0 ? Math.ceil(left / p) : null,
  };
}

export type Allowance = {
  /** Used since the month began. */
  used: number;
  /** Usual use in a day, from the last seven finished days. */
  daily: number;
  /** Where the month ends at that pace. */
  ends: number;
  /** The day of this month it runs out, or null when it lasts. */
  out: string | null;
  /** Growing use: the first month whose total passes the limit, as days from now. */
  days: number | null;
};

/** Something that starts over every month: server calls, processor time, map loads. */
export function monthly(
  points: Point[],
  limit: number,
  today: string,
): Allowance {
  const month = today.slice(0, 7);
  const size = new Date(
    Date.UTC(+today.slice(0, 4), +today.slice(5, 7), 0),
  ).getUTCDate();
  const done = points.filter((p) => p.day < today);
  const recent = done.slice(-7);
  const daily = recent.length
    ? recent.reduce((a, p) => a + p.v, 0) / recent.length
    : 0;
  const mine = points.filter((p) => p.day.startsWith(month));
  const seen = mine.reduce((a, p) => a + p.v, 0);
  // Days of this month from before the counting began are filled in at the usual pace.
  const first = mine[0] ? +mine[0].day.slice(8) : +today.slice(8);
  const used = seen + (first - 1) * daily;
  const left = size - +today.slice(8);
  const ends = used + left * daily;
  let out: string | null = null;
  if (used >= limit) out = today;
  else if (ends > limit && daily > 0)
    out = new Date(at(today) + Math.ceil((limit - used) / daily) * DAY)
      .toISOString()
      .slice(0, 10);
  // Use that grows from week to week passes the allowance in some later month.
  const grow = done.length > 6 ? pace(done, 30) : 0;
  const days =
    out !== null
      ? Math.max(0, Math.round((at(out) - at(today)) / DAY))
      : grow > 0
        ? Math.ceil((limit / 30 - daily) / grow)
        : null;
  return { used, daily, ends, out, days };
}

export const dayAfter = (today: string, days: number) =>
  new Date(at(today) + days * DAY).toISOString().slice(0, 10);

const FAR = 5 * 365;
/** Past five years nobody can say; it reads as "not coming". */
export const coming = (days: number | null) => days !== null && days <= FAR;

const long = (day: string, o: Intl.DateTimeFormatOptions) =>
  new Date(at(day)).toLocaleDateString("en-US", { timeZone: "UTC", ...o });

/** The date in words, only as exact as the guess is good. */
export function when(today: string, days: number | null): string {
  if (days === null || !coming(days)) return "No end in sight";
  if (days <= 0) return "Now";
  const d = dayAfter(today, days);
  return days < 45
    ? long(d, { month: "long", day: "numeric" })
    : long(d, { month: "long", year: "numeric" });
}

/** "in about 3 years" beside the date. */
export function away(days: number | null): string {
  if (days === null || !coming(days)) return "at today's pace";
  if (days <= 0) return "the free amount is used up";
  if (days < 14) return `in ${days} day${days === 1 ? "" : "s"}`;
  if (days < 60) return `in about ${Math.round(days / 7)} weeks`;
  if (days < 550) return `in about ${Math.round(days / 30.4)} months`;
  const y = Math.round((days / 365) * 2) / 2;
  return `in about ${y === Math.floor(y) ? y : y.toFixed(1)} years`;
}

export type Level = "ok" | "soon" | "now";
/** Under a month is urgent, under half a year is worth a look. */
export const level = (days: number | null): Level =>
  days !== null && days <= 30
    ? "now"
    : days !== null && days <= 180
      ? "soon"
      : "ok";
