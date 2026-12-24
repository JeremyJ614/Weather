/**
 * The real weather a badge was earned in, as it is kept with the award (`member_badges.storm`).
 * Small and plain: one hour at one place.
 */
export type Sealed = {
  v: 1;
  /** The minute it was earned (ISO, UTC). */
  at: string;
  /** "Dayton, Ohio" */
  place: string;
  /** The sun's height over the horizon there and then, in degrees. */
  sun: number;
  /** The moon: height, compass bearing, and how far through its month (0 new, 0.5 full). */
  moon: [number, number, number];
  /** The WMO weather code of that hour. */
  code: number;
  /** °F */
  temp: number;
  /** Percent of the sky. */
  cloud: number;
  /** Millimeters in the hour, and centimeters of snow. */
  rain: number;
  snow: number;
  /** Miles an hour, and where it blew from. */
  wind: number;
  gust: number;
  dir: number;
};

const num = (x: unknown, lo: number, hi: number, places = 0) => {
  const n = typeof x === "string" ? Number(x) : x;
  if (typeof n !== "number" || !Number.isFinite(n) || n < lo || n > hi)
    return null;
  return Math.round(n * 10 ** places) / 10 ** places;
};
/** An award's weather as the database hands it back, checked and in one fixed order. */
export function tidy(x: unknown): Sealed | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  const m = Array.isArray(o.moon) ? o.moon : [];
  const at = typeof o.at === "string" ? Date.parse(o.at) : NaN;
  const row = [
    num(o.sun, -90, 90, 1),
    num(m[0], -90, 90, 1),
    num(m[1], 0, 360),
    num(m[2], 0, 1, 3),
    num(o.code, 0, 99),
    num(o.temp, -100, 150),
    num(o.cloud, 0, 100),
    num(o.rain, 0, 300, 2),
    num(o.snow, 0, 100, 2),
    num(o.wind, 0, 300),
    num(o.gust, 0, 350),
    num(o.dir, 0, 360),
  ];
  if (!Number.isFinite(at) || row.some((v) => v === null)) return null;
  const [sun, ma, mz, mp, code, temp, cloud, rain, snow, wind, gust, dir] =
    row as number[];
  return {
    v: 1,
    at: `${new Date(at).toISOString().slice(0, 19)}Z`,
    place: typeof o.place === "string" ? o.place.slice(0, 60) : "",
    sun,
    moon: [ma, mz, mp],
    code,
    temp,
    cloud,
    rain,
    snow,
    wind,
    gust,
    dir,
  };
}
