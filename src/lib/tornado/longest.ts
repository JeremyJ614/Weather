/**
 * The longest tornado paths in NOAA's records (Storm Prediction Center, 1950 to 2025), longest
 * first: day, where it began and ended, rating, miles. Read from the SPC's own table 2026-12-25.
 * Before the 1990s one entry can hold several tornadoes from the same storm.
 */
export type LongTrack = {
  day: string;
  from: string;
  to: string;
  ef: number;
  miles: number;
};
const T = (
  day: string,
  from: string,
  to: string,
  ef: number,
  miles: number,
): LongTrack => ({ day, from, to, ef, miles });
export const LONGEST: LongTrack[] = [
  T("1953-03-22", "Louisiana", "Mississippi", 2, 234.7),
  T("1969-04-18", "Georgia", "Georgia", 2, 217.8),
  T("1966-03-03", "Mississippi", "Alabama", 5, 202.5),
  T("1971-02-21", "Mississippi", "Tennessee", 4, 202.1),
  T("1965-05-24", "Nebraska", "Nebraska", 1, 176.4),
  T("1970-04-29", "Oklahoma", "Oklahoma", 2, 170.5),
  T("1973-09-25", "Kansas", "Nebraska", 3, 169.7),
  T("2021-12-10", "Tennessee", "Kentucky", 4, 168.5),
  T("1975-01-12", "Florida", "Georgia", 2, 168.5),
  T("1953-05-10", "Iowa", "Wisconsin", 4, 162),
  T("1992-11-23", "North Carolina", "North Carolina", 3, 160),
  T("1953-04-09", "Illinois", "Indiana", 3, 156.7),
  T("1961-06-21", "South Dakota", "South Dakota", 3, 156.3),
  T("2010-04-24", "Louisiana", "Mississippi", 4, 149),
];

const R = 3958.8;
const rad = Math.PI / 180;
export const COASTS = {
  from: [-118.41, 34.0] as const,
  to: [-73.97, 40.72] as const,
};
/** Miles between two places, and the place a share of the way along the shortest line. */
export function between(a: readonly number[], b: readonly number[]) {
  const [x1, y1, x2, y2] = [a[0] * rad, a[1] * rad, b[0] * rad, b[1] * rad];
  const d =
    2 *
    Math.asin(
      Math.sqrt(
        Math.sin((y2 - y1) / 2) ** 2 +
          Math.cos(y1) * Math.cos(y2) * Math.sin((x2 - x1) / 2) ** 2,
      ),
    );
  return {
    miles: d * R,
    at(k: number): [number, number] {
      const p = Math.sin((1 - k) * d) / Math.sin(d);
      const q = Math.sin(k * d) / Math.sin(d);
      const x =
        p * Math.cos(y1) * Math.cos(x1) + q * Math.cos(y2) * Math.cos(x2);
      const y =
        p * Math.cos(y1) * Math.sin(x1) + q * Math.cos(y2) * Math.sin(x2);
      const z = p * Math.sin(y1) + q * Math.sin(y2);
      return [Math.atan2(y, x) / rad, Math.atan2(z, Math.hypot(x, y)) / rad];
    },
  };
}
/** The tracks laid end to end until they cover `miles`: each with the mile it starts and ends at. */
export function chain(miles: number, list = LONGEST) {
  const out: (LongTrack & { a: number; b: number })[] = [];
  let at = 0;
  for (const t of list) {
    if (at >= miles) break;
    out.push({ ...t, a: at, b: at + t.miles });
    at += t.miles;
  }
  return out;
}
