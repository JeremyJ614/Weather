import { kindFor } from "@/features/weather/kinds";
import type { Hour } from "@/lib/weather/types";
import { fallOf, windOf } from "./scales";

/** The hours that matter (upgrade 10.3): what the Storm Dial's buttons spin to. */
export type Moment = {
  id: string;
  icon:
    | "rain"
    | "snow"
    | "ice"
    | "storm"
    | "dry"
    | "warm"
    | "cold"
    | "wind"
    | "sun"
    | "moon";
  label: string;
  at: number;
};
const HOUR = 3600_000;
const WET = 40;
const DRY = 25;
const FALLS = { rain: "Rain", snow: "Snow", ice: "Ice", storm: "Storms" };

export function momentsOf(
  hours: Hour[],
  sun: { rise: Date | null; set: Date | null }[],
  now: number,
): Moment[] {
  const day = hours.filter((h) => Date.parse(h.start) < now + 26 * HOUR);
  if (day.length < 6) return [];
  const at = (h: Hour) => Math.max(now, Date.parse(h.start));
  const out: Moment[] = [];
  const pop = (h: Hour) => h.pop ?? 0;
  const fall = (h: Hour) => fallOf(kindFor(h.short, h.isDay));
  // When it starts, or when it ends if it's already coming down. Two days ahead at most.
  if (pop(hours[0]) >= WET) {
    const end = hours.find((h) => pop(h) < DRY);
    if (end)
      out.push({ id: "dry", icon: "dry", label: "Dries out", at: at(end) });
  } else {
    const i = hours.slice(0, 48).findIndex((h) => pop(h) >= WET);
    if (i > 0)
      out.push({
        id: "wet",
        icon: fall(hours[i]),
        label: `${FALLS[fall(hours[i])]} likely`,
        at: at(hours[i]),
      });
  }
  const top = (score: (h: Hour) => number) =>
    day.reduce((a, b) => (score(b) > score(a) ? b : a));
  const [warm, cold, wind] = [
    top((h) => h.temp),
    top((h) => -h.temp),
    top((h) => windOf(h.wind).mph),
  ];
  if (warm.temp - cold.temp >= 4) {
    out.push({ id: "warm", icon: "warm", label: "Warmest", at: at(warm) });
    out.push({ id: "cold", icon: "cold", label: "Coldest", at: at(cold) });
  }
  if (windOf(wind.wind).mph >= 15)
    out.push({ id: "wind", icon: "wind", label: "Windiest", at: at(wind) });
  const next = (list: (Date | null)[]) =>
    list
      .map((d) => d?.getTime() ?? 0)
      .find((t) => t > now && t < now + 26 * HOUR);
  const [rise, set] = [
    next(sun.map((s) => s.rise)),
    next(sun.map((s) => s.set)),
  ];
  if (rise) out.push({ id: "rise", icon: "sun", label: "Sunrise", at: rise });
  if (set) out.push({ id: "set", icon: "moon", label: "Sunset", at: set });
  // Two things in the same hour would spin to the same place: the first one keeps it.
  return out
    .filter(
      (m, i) => !out.slice(0, i).some((x) => Math.abs(x.at - m.at) < HOUR / 2),
    )
    .sort((a, b) => a.at - b.at);
}
