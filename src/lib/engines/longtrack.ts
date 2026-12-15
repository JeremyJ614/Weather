/**
 * Long Track Tornado Potential (W2-18), the pure part. Long track tornadoes favor strong deep
 * shear, fast storm motion, low cloud bases, strong 0 to 1 km spin and storms that ride along
 * a boundary (Garner 2012; Thompson and others). A tornado's possible life grows with each;
 * times the storm's speed, that is a path length in miles.
 */
const clamp = (x: number, lo: number, hi: number) =>
  Math.max(lo, Math.min(hi, x));

export type LtInputs = {
  /** 0 to 6 km bulk shear, kt. */
  shear: number;
  /** Storm motion, kt. */
  speed: number;
  /** Cloud base (LCL) above ground, m. */
  lcl: number;
  /** 0 to 1 km storm relative helicity, m²/s². */
  srh1: number;
  /** 0 to 1: how sharp a boundary is nearby and how closely storms run along it. */
  along: number;
};

/** Minutes a tornado could last in this setup. */
export function lifeMinutes(x: LtInputs) {
  const spin = clamp(x.srh1 / 150, 0.5, 3);
  const base =
    x.lcl <= 800
      ? 1.3
      : x.lcl >= 1600
        ? 0.6
        : 1.3 - ((x.lcl - 800) / 800) * 0.7;
  const deep =
    x.shear <= 30
      ? 0.6
      : x.shear >= 60
        ? 1.5
        : 0.6 + ((x.shear - 30) / 30) * 0.9;
  const ride = 1 + 0.5 * clamp(x.along, 0, 1);
  return 8 * spin * base * deep * ride;
}

/** Longest likely path, miles. */
export function pathMiles(x: LtInputs) {
  return clamp((x.speed * 1.15078 * lifeMinutes(x)) / 60, 0, 120);
}

export const LT_LEVELS = [
  { min: 50, name: "Extreme Track" },
  { min: 25, name: "Long Track" },
  { min: 10, name: "Long Lived" },
  { min: 3, name: "Short Lived" },
];
export const levelOf = (mi: number) =>
  LT_LEVELS.find((l) => mi >= l.min)?.name ?? null;
/** The likely range around the longest path. */
export const rangeOf = (mi: number): [number, number] => [
  Math.round(mi / 1.8),
  Math.round(mi * 1.4),
];
