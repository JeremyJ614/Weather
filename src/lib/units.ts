/**
 * One place for every unit a visitor can switch: temperature, wind, rain, distance, pressure.
 * Data stays in US units (that is what the National Weather Service sends); these helpers
 * convert at the last step, so a number never shows in two systems at once.
 */
export type Units = "us" | "metric";
export const UNITS: Units[] = ["us", "metric"];

export const fToC = (f: number) => ((f - 32) * 5) / 9;
export const mphToKmh = (m: number) => m * 1.609344;
export const inToMm = (i: number) => i * 25.4;
export const miToKm = (m: number) => m * 1.609344;
export const ftToM = (f: number) => f * 0.3048;
export const inHgToHpa = (i: number) => i * 33.8639;

const r = (n: number) => Math.round(n);

/** A temperature given in °F, as a bare number in the chosen unit. */
export const temp = (f: number, u: Units) => r(u === "metric" ? fToC(f) : f);
/** The degree sign to print after a number (no letter: the number alone reads cleanly). */
export const degree = (u: Units) => (u === "metric" ? "°C" : "°F");
export const fmtTemp = (f: number | null | undefined, u: Units) =>
  f == null || !Number.isFinite(f) ? "–" : `${temp(f, u)}°`;

export const wind = (mph: number, u: Units) =>
  r(u === "metric" ? mphToKmh(mph) : mph);
export const windUnit = (u: Units) => (u === "metric" ? "km/h" : "mph");
export const fmtWind = (mph: number | null | undefined, u: Units) =>
  mph == null || !Number.isFinite(mph) ? "–" : `${wind(mph, u)} ${windUnit(u)}`;

/** Rain or snow depth given in inches. Metric shows whole millimetres, or one decimal under 10. */
export function fmtRain(inches: number, u: Units) {
  if (u === "us") return `${Math.round(inches * 100) / 100} in`;
  const mm = inToMm(inches);
  return `${mm < 10 ? Math.round(mm * 10) / 10 : r(mm)} mm`;
}
export const fmtDistance = (miles: number, u: Units) =>
  u === "metric" ? `${r(miToKm(miles))} km` : `${r(miles)} mi`;
export const fmtPressure = (inHg: number, u: Units) =>
  u === "metric" ? `${r(inHgToHpa(inHg))} hPa` : `${inHg.toFixed(2)} inHg`;

/**
 * Rewrites the units inside a sentence the National Weather Service wrote ("High near 75.
 * Wind 5 to 10 mph, gusts to 20 mph. Snow of 2 to 4 inches"). US text is returned untouched.
 */
export function convertText(text: string, u: Units): string {
  if (u === "us" || !text) return text;
  return text
    .replace(
      /(\d+(?:\.\d+)?)(?:\s*(?:to|and|-|–)\s*(\d+(?:\.\d+)?))?\s*mph\b/gi,
      (_, a: string, b?: string) =>
        b
          ? `${wind(Number(a), u)} to ${wind(Number(b), u)} km/h`
          : `${wind(Number(a), u)} km/h`,
    )
    .replace(/(-?\d+)\s*°\s*F\b/g, (_, n: string) => `${temp(Number(n), u)}°C`)
    .replace(
      /\b(high|low|temperatures?|near|around|falling to|rising to|steady near|to)(\s+(?:near|around|of|in the|about)?\s*)(-?\d+)\b(?!\s*(?:%|percent|mph|km|in\b|inch|mm|mi\b|miles|to\s+\d+\s*(?:mph|inch)))/gi,
      (m, w: string, mid: string, n: string) =>
        /^(high|low|temperatures?|near|around|falling to|rising to|steady near)$/i.test(
          w,
        )
          ? `${w}${mid}${temp(Number(n), u)}`
          : m,
    )
    .replace(
      /(\d+(?:\.\d+)?)(?:\s*to\s*(\d+(?:\.\d+)?))?\s*inch(?:es)?\b/gi,
      (_, a: string, b?: string) => {
        const f = (x: string) => {
          const mm = inToMm(Number(x));
          return mm < 10 ? String(Math.round(mm * 10) / 10) : String(r(mm));
        };
        return b ? `${f(a)} to ${f(b)} mm` : `${f(a)} mm`;
      },
    )
    .replace(
      /(\d+(?:\.\d+)?)\s*miles?\b/gi,
      (_, n: string) => `${r(miToKm(Number(n)))} km`,
    );
}

/** The system a visitor most likely wants, from their browser language. */
export function unitsFor(language: string | undefined): Units {
  const region = /[-_]([A-Za-z]{2})\b/.exec(language ?? "")?.[1]?.toUpperCase();
  if (!region) return "us";
  return ["US", "LR", "MM", "BS", "BZ", "KY", "PW"].includes(region)
    ? "us"
    : "metric";
}

/** A temperature with its letter ("75°F", "24°C"), for labels that stand alone. */
export const fmtTempU = (f: number, u: Units) => `${temp(f, u)}${degree(u)}`;
/** A temperature difference in °F, as a whole number in the chosen unit. */
export const delta = (f: number, u: Units) =>
  r(u === "metric" ? (f * 5) / 9 : f);
