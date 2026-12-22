/**
 * Reading lightning around one place (W6): is it closing in, when is it safe again, and where
 * is the nearest lightning when there's none close by. Pure; distances come from NOAA's 8 km
 * frames, so they are good to a few miles.
 */
export type NearFrame = {
  t: string;
  in10: number;
  in30: number;
  in60: number;
  nearest: { miles: number; bearing: number } | null;
  peak: number;
};

export const compass = (deg: number) =>
  ["N", "NE", "E", "SE", "S", "SW", "W", "NW"][
    Math.round((((deg % 360) + 360) % 360) / 45) % 8
  ];
const LONG: Record<string, string> = {
  N: "north",
  NE: "northeast",
  E: "east",
  SE: "southeast",
  S: "south",
  SW: "southwest",
  W: "west",
  NW: "northwest",
};
export const compassWord = (deg: number) => LONG[compass(deg)];

/** Miles east and north of `from`, for a flat drawing around it. */
export function offset(from: [number, number], lat: number, lon: number) {
  const k = 69.1;
  return [
    (lon - from[1]) * k * Math.cos((((lat + from[0]) / 2) * Math.PI) / 180),
    (lat - from[0]) * k,
  ] as [number, number];
}
export const awayFrom = (from: [number, number], lat: number, lon: number) => {
  const [x, y] = offset(from, lat, lon);
  return {
    miles: Math.round(Math.hypot(x, y)),
    bearing: ((Math.atan2(x, y) * 180) / Math.PI + 360) % 360,
  };
};

export type Motion =
  | { way: "closing"; mph: number; minutes: number | null }
  | { way: "leaving" | "holding"; mph: number; minutes: null };

/**
 * How the nearest edge of the lightning has moved over the frames. `minutes` is how long until
 * it is overhead at that pace, only when it is close and closing steadily; null otherwise.
 */
export function motion(frames: NearFrame[]): Motion | null {
  const f = frames.filter((x) => x.nearest && x.nearest.miles <= 120);
  if (f.length < 2) return null;
  const a = f[0];
  const b = f[f.length - 1];
  const hours = (Date.parse(b.t) - Date.parse(a.t)) / 3_600_000;
  if (hours <= 0) return null;
  const mph = Math.round((a.nearest!.miles - b.nearest!.miles) / hours);
  if (Math.abs(mph) < 6) return { way: "holding", mph: 0, minutes: null };
  if (mph < 0) return { way: "leaving", mph: -mph, minutes: null };
  const minutes = Math.round((b.nearest!.miles / mph) * 60);
  // A jump past 80 mph is a new storm popping up closer, not one racing in.
  return {
    way: "closing",
    mph,
    minutes: mph <= 80 && minutes <= 180 ? minutes : null,
  };
}

/** When 30 minutes have passed since the last frame with lightning within 10 miles (ms), or null. */
export function allClearAt(frames: NearFrame[]): number | null {
  const last = [...frames].reverse().find((f) => f.in10 > 0);
  return last ? Date.parse(last.t) + 30 * 60_000 : null;
}

/** The heat grid's cells as [miles east, miles north, class] around a place, out to `range`. */
export function heatAround(
  heat: { w: number; h: number; c: number[] },
  box: [number, number, number, number],
  from: [number, number],
  range: number,
): [number, number, number][] {
  const out: [number, number, number][] = [];
  const dx = (box[2] - box[0]) / heat.w;
  const dy = (box[3] - box[1]) / heat.h;
  for (let i = 0; i + 1 < heat.c.length; i += 2) {
    const at = heat.c[i];
    const lat = box[3] - (Math.floor(at / heat.w) + 0.5) * dy;
    const lon = box[0] + ((at % heat.w) + 0.5) * dx;
    const [x, y] = offset(from, lat, lon);
    if (Math.hypot(x, y) <= range) out.push([x, y, heat.c[i + 1]]);
  }
  return out;
}

/** Miles to a flash from the seconds between it and its thunder (sound covers a mile in 4.7 s). */
export const flashMiles = (seconds: number) =>
  Math.round((seconds / 4.7) * 10) / 10;
