import type { Kind } from "@/features/weather/kinds";
import type { Air } from "./air";

/** What a forecast's wording means for the sky. */
type Look = Pick<Air, "cover" | "heavy" | "haze" | "tint"> & {
  fall?: "rain" | "snow";
  /** 0 to 1. */
  hard?: number;
  storm?: boolean;
};
const SMOKE = { rgb: [1.42, 0.9, 0.55] as [number, number, number], k: 0.55 };
const DUST = { rgb: [1.3, 0.96, 0.6] as [number, number, number], k: 0.6 };
const GREEN = { rgb: [0.72, 1.1, 0.95] as [number, number, number], k: 0.32 };
const sky = (cover: number, heavy = 0, more: Partial<Look> = {}): Look => ({
  cover,
  heavy,
  haze: 1,
  ...more,
});
const rain = (hard: number) => ({ fall: "rain" as const, hard });
const snow = (hard: number) => ({ fall: "snow" as const, hard });

export const LOOKS: Record<Kind, Look> = {
  "clear-day": sky(0),
  "clear-night": sky(0),
  "mostly-sunny": sky(0.2),
  "mostly-clear": sky(0.2),
  "partly-day": sky(0.46),
  "partly-night": sky(0.46),
  "mostly-cloudy-day": sky(0.76, 0.12),
  "mostly-cloudy-night": sky(0.76, 0.12),
  cloudy: sky(1, 0.2),
  fog: sky(0.9, 0.1, { haze: 5 }),
  haze: sky(0.1, 0, { haze: 5 }),
  smoke: sky(0.25, 0.1, { haze: 6, tint: SMOKE }),
  dust: sky(0.2, 0.1, { haze: 6, tint: DUST }),
  wind: sky(0.34),
  drizzle: sky(0.95, 0.3, rain(0.25)),
  "chance-rain-day": sky(0.72, 0.3, rain(0.35)),
  "chance-rain-night": sky(0.72, 0.3, rain(0.35)),
  rain: sky(1, 0.45, rain(0.65)),
  "heavy-rain": sky(1, 0.7, rain(1)),
  tstorm: sky(1, 0.85, { ...rain(0.8), storm: true, tint: GREEN }),
  "tstorm-day": sky(0.86, 0.8, { ...rain(0.6), storm: true }),
  "tstorm-night": sky(0.86, 0.8, { ...rain(0.6), storm: true }),
  severe: sky(1, 1, { ...rain(1), storm: true, tint: GREEN }),
  snow: sky(1, 0.15, snow(0.7)),
  "heavy-snow": sky(1, 0.3, snow(1)),
  flurries: sky(0.8, 0.1, snow(0.3)),
  "chance-snow-day": sky(0.75, 0.12, snow(0.4)),
  "chance-snow-night": sky(0.75, 0.12, snow(0.4)),
  sleet: sky(1, 0.4, rain(0.4)),
  "freezing-rain": sky(1, 0.4, rain(0.5)),
  mix: sky(1, 0.35, snow(0.5)),
  hail: sky(1, 0.95, { ...rain(0.8), storm: true, tint: GREEN }),
  hot: sky(0, 0, { haze: 2.4 }),
  cold: sky(0.08),
  tornado: sky(1, 1, { ...rain(0.5), storm: true, tint: GREEN }),
};
