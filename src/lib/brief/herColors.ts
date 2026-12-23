import { pick, type Colors } from "@/lib/colors/pick";

/** Owner W1: the colors of Andrea's picture and clip (Admin → Map & data colors → Her Daily Brief). */
export const HER_COLORS: { key: string; label: string; color: string }[] = [
  {
    key: "accent",
    label: "Card accent (frame, glow, headings)",
    color: "#ff1f8f",
  },
  { key: "rain", label: "Rain chance", color: "#3fa9ff" },
  { key: "storm", label: "Storm chance", color: "#b46bff" },
  { key: "torn", label: "Tornado chance", color: "#ff3b5c" },
  { key: "hail", label: "Hail chance", color: "#3fe8c4" },
  { key: "warm", label: "Warm temperatures", color: "#ffb347" },
  { key: "cold", label: "Cold temperatures", color: "#6fc8ff" },
  { key: "sun", label: "Sunny sky glow", color: "#ffc94d" },
  { key: "snow", label: "Snowy sky glow", color: "#cfe8ff" },
  { key: "cloud", label: "Cloudy sky glow", color: "#5fd3e8" },
];
export const herColor = (colors: Colors, key: string) =>
  pick(colors, `her:${key}`, HER_COLORS.find((x) => x.key === key)!.color);
export const herPalette = (colors: Colors) =>
  Object.fromEntries(
    HER_COLORS.map((c) => [c.key, herColor(colors, c.key)]),
  ) as Record<string, string>;
