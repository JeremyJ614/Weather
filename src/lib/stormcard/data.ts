import "server-only";
import { parseRpts, stormOfDay, type Card } from "./core";

const UA = { "User-Agent": "StormSync Weather (weather.sswx.space)" };
const ymd = (d: Date) => d.toISOString().slice(0, 10);

/** The convective day (12Z to 12Z) a moment falls in. */
export const convDay = (t = Date.now()) => ymd(new Date(t - 12 * 3600_000));

async function rpts(day: string) {
  const age = (Date.now() - Date.parse(`${day}T12:00:00Z`)) / 86400_000;
  const file = `${day.slice(2, 4)}${day.slice(5, 7)}${day.slice(8, 10)}_rpts_filtered.csv`;
  const url =
    day === convDay()
      ? "https://www.spc.noaa.gov/climo/reports/today_filtered.csv"
      : `https://www.spc.noaa.gov/climo/reports/${file}`;
  try {
    const r = await fetch(url, {
      headers: UA,
      next: { revalidate: age > 3 ? 2592000 : age > 1 ? 21600 : 900 },
      signal: AbortSignal.timeout(12000),
    });
    return r.ok ? parseRpts(day, await r.text()) : [];
  } catch {
    return [];
  }
}

export async function cardFor(day: string): Promise<Card | null> {
  return stormOfDay(day, await rpts(day));
}

/** The latest day in the last two weeks that had a storm worth a card. */
export async function latestCard(): Promise<Card | null> {
  const now = Date.now();
  for (let i = 0; i < 14; i++) {
    const c = await cardFor(convDay(now - i * 86400_000));
    if (c) return c;
  }
  return null;
}
