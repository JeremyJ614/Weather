/**
 * The spring severe season in numbers (Severe Season Trailer, upgrade 12.4). Counted from the
 * Storm Prediction Center's tornado table, 1950 to 2025, one row a tornado. "Usual" is 1996 to 2025.
 */
export const MONTHS = [
  { name: "MARCH", usual: 98 },
  { name: "APRIL", usual: 198 },
  { name: "MAY", usual: 278 },
  { name: "JUNE", usual: 197 },
] as const;
/** March through June: the 30-year average, and the count in 2025. */
export const SPRING = { usual: 771, last: 1079, lastYear: 2025 };
/** EF4 and EF5 (F4 and F5) tornadoes since 1996, and how many came in those four months. */
export const VIOLENT = { all: 172, spring: 130 };

const DAY = 86_400_000;
/** The next season to begin on March 1, or the one under way (March to June). */
export function comingSeason(now: number) {
  const d = new Date(now);
  const y = d.getUTCFullYear();
  const start = Date.UTC(y, 2, 1);
  if (now >= start && now < Date.UTC(y, 6, 1))
    return { year: y, days: 0, on: true };
  const year = now < start ? y : y + 1;
  return {
    year,
    days: Math.ceil((Date.UTC(year, 2, 1) - now) / DAY),
    on: false,
  };
}
