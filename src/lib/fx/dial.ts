/** Geometry and words for the 270 degree dial. The arc opens at the bottom. */
export const SWEEP = 270;
export const START = -135; // degrees from straight up

export const clamp = (n: number, lo: number, hi: number) =>
  Math.min(hi, Math.max(lo, n));

/** Fraction 0..1 around the arc for a value. */
export const fractionOf = (v: number, min: number, max: number) =>
  clamp((v - min) / (max - min || 1), 0, 1);

/** Angle in degrees from straight up (-135..135) for a value. */
export const angleOf = (v: number, min: number, max: number) =>
  START + SWEEP * fractionOf(v, min, max);

/**
 * The value under a pointer. `dx`, `dy` are the pointer's offset from the dial centre (y down).
 * Pointer angles in the dead gap at the bottom snap to the nearer end.
 */
export function valueAt(
  dx: number,
  dy: number,
  min: number,
  max: number,
  step: number,
): number {
  let deg = (Math.atan2(dx, -dy) * 180) / Math.PI; // 0 up, clockwise positive
  deg = clamp(deg, START, -START);
  const raw = min + ((deg - START) / SWEEP) * (max - min);
  return clamp(Math.round(raw / step) * step, min, max);
}

/** The dial's word for an air temperature in °F. */
export function tempWord(f: number): string {
  if (f <= 20) return "Dangerously cold";
  if (f <= 32) return "Freezing";
  if (f <= 45) return "Cold";
  if (f <= 59) return "Cool";
  if (f <= 79) return "Comfortable";
  if (f <= 89) return "Warm";
  if (f <= 99) return "Hot";
  if (f <= 109) return "Very hot";
  return "Dangerous heat";
}

/** Cold-to-hot colour stops along the arc (blue, teal, green, amber, red). */
export const HEAT_STOPS = [
  "#4d8dff",
  "#35c9e8",
  "#5be3a0",
  "#ffd166",
  "#ff7a45",
  "#ff3b4a",
];
