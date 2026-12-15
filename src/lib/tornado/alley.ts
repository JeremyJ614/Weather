/**
 * Tornado Alley Through the Year (W4-30), the pure part: the weekly tornado climatology built by
 * `scripts/tornado_weeks.py` from the app's own tornado database (the last 30 finished years of
 * SPC's record), read back. Values are average tornadoes per year starting in each 1 degree box
 * in that week of the year, smoothed in space and time. It is an average, never a forecast.
 */

export type AlleyData = {
  years: [number, number];
  lat0: number;
  lon0: number;
  step: number;
  w: number;
  h: number;
  top: number;
  /** Base64 bytes, 52 weeks of w*h boxes, square root scale of `top`. */
  grid: string;
  /** Average tornadoes in the whole country each week. */
  us: number[];
  /** State: [peak week, average that week, average year]. */
  states: Record<string, [number, number, number]>;
  /** The middle of each week's hot zone [lat, lon]. */
  zone: [number, number][];
};

export const WEEKS = 52;

/** The bytes as values (average tornadoes a year in that box and week). */
export function decode(d: AlleyData): Float32Array {
  const bin =
    typeof atob === "function"
      ? atob(d.grid)
      : Buffer.from(d.grid, "base64").toString("binary");
  const out = new Float32Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    const q = bin.charCodeAt(i) / 255;
    out[i] = q * q * d.top;
  }
  return out;
}

/** One week's value at a point (bilinear between box middles; 0 outside the grid). */
export function valueAt(
  d: AlleyData,
  vals: Float32Array,
  week: number,
  lat: number,
  lon: number,
) {
  const gx = (lon - d.lon0) / d.step - 0.5;
  const gy = (lat - d.lat0) / d.step - 0.5;
  if (gx < -0.5 || gy < -0.5 || gx > d.w - 0.5 || gy > d.h - 0.5) return 0;
  const x0 = Math.max(0, Math.min(d.w - 1, Math.floor(gx)));
  const y0 = Math.max(0, Math.min(d.h - 1, Math.floor(gy)));
  const x1 = Math.min(d.w - 1, x0 + 1);
  const y1 = Math.min(d.h - 1, y0 + 1);
  const fx = Math.max(0, Math.min(1, gx - x0));
  const fy = Math.max(0, Math.min(1, gy - y0));
  const base = (((week % WEEKS) + WEEKS) % WEEKS) * d.w * d.h;
  const v = (x: number, y: number) => vals[base + y * d.w + x];
  return (
    (v(x0, y0) * (1 - fx) + v(x1, y0) * fx) * (1 - fy) +
    (v(x0, y1) * (1 - fx) + v(x1, y1) * fx) * fy
  );
}

const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

/** "May 6 to 12" (or "Apr 29 to May 5") for a week of the year (week 51 runs to Dec 31). */
export function weekLabel(week: number) {
  const w = ((week % WEEKS) + WEEKS) % WEEKS;
  const a = new Date(Date.UTC(2025, 0, 1 + 7 * w));
  const b = new Date(Date.UTC(2025, 0, w === WEEKS - 1 ? 365 : 7 + 7 * w));
  const am = MONTHS[a.getUTCMonth()];
  const bm = MONTHS[b.getUTCMonth()];
  return am === bm
    ? `${am} ${a.getUTCDate()} to ${b.getUTCDate()}`
    : `${am} ${a.getUTCDate()} to ${bm} ${b.getUTCDate()}`;
}

/** The week of the year a moment falls in (US Central calendar date). */
export function weekOf(ms: number) {
  const ymd = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Chicago",
  }).format(new Date(ms));
  const [y, m, d] = ymd.split("-").map(Number);
  const doy = (Date.UTC(y, m - 1, d) - Date.UTC(y, 0, 1)) / 86_400_000 + 1;
  return Math.min(WEEKS - 1, Math.floor((doy - 1) / 7));
}

/** A plain name for where a hot zone sits. */
export function regionName(lat: number, lon: number) {
  if (lat < 30.6 && lon > -90) return "Gulf Coast";
  if (lon > -82.5) return lat < 37 ? "Carolinas" : "Mid Atlantic";
  if (lon > -91) {
    if (lat < 36.5) return "Dixie Alley";
    if (lat < 41.5) return "Ohio Valley";
    return "Great Lakes";
  }
  if (lon > -95.5) {
    if (lat < 36) return "Lower Mississippi Valley";
    if (lat < 41.5) return "Mid Mississippi Valley";
    return "Upper Midwest";
  }
  if (lat < 36.5) return "Southern Plains";
  if (lat < 41) return "Central Plains";
  return "Northern Plains";
}

/** The busiest week in the whole country. */
export function peakWeek(d: AlleyData) {
  return d.us.reduce((b, v, i) => (v > d.us[b] ? i : b), 0);
}
