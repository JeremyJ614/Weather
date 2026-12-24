import type { Sealed } from "./sealed";

/** The weather a badge was earned in, in words. */
const SKY: Record<number, string> = {
  0: "Clear sky",
  1: "Mostly clear",
  2: "Partly cloudy",
  3: "Overcast",
  45: "Fog",
  48: "Freezing fog",
  51: "Light drizzle",
  53: "Drizzle",
  55: "Heavy drizzle",
  56: "Freezing drizzle",
  57: "Freezing drizzle",
  61: "Light rain",
  63: "Rain",
  65: "Heavy rain",
  66: "Freezing rain",
  67: "Freezing rain",
  71: "Light snow",
  73: "Snow",
  75: "Heavy snow",
  77: "Snow grains",
  80: "Showers",
  81: "Showers",
  82: "Downpour",
  85: "Snow showers",
  86: "Heavy snow showers",
  95: "Thunderstorm",
  96: "Thunderstorm, hail",
  99: "Severe thunderstorm, hail",
};
export const skyWords = (s: Pick<Sealed, "code">) => SKY[s.code] ?? "Clouds";

const PTS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
export const windWords = (s: Pick<Sealed, "wind" | "dir">) =>
  s.wind < 2 ? "Calm" : `${PTS[Math.round(s.dir / 45) % 8]} ${s.wind} mph`;

/** What the sun or the moon was doing: "Sun 34° up", "Moonlit night"… */
export function lightWords(s: Pick<Sealed, "sun" | "moon">) {
  if (s.sun > 6) return `Sun ${Math.round(s.sun)}° up`;
  if (s.sun > -1) return "Sun on the horizon";
  if (s.sun > -7) return "Twilight";
  const full = 1 - Math.abs(s.moon[2] - 0.5) * 2;
  if (s.moon[0] > 3) return full > 0.9 ? "Full moon up" : "Moon up";
  return "Dark night";
}
