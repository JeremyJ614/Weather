/**
 * Storm Structure Score (W2-24), the pure part: the odds a storm will look spectacular.
 * Crisp structure needs storms that can rotate (CAPE and deep shear), air clear enough to
 * see them (high cloud bases, little smoke, low moisture so the storm isn't buried in rain:
 * the low precipitation supercell recipe) and low sun to light them.
 */
const f = (v: number, lo: number, hi: number) =>
  Math.max(0, Math.min(1, (v - lo) / (hi - lo)));

export type StructureIn = {
  cape: number;
  cin: number;
  /** kt */
  shear: number;
  /** cloud base above ground, m */
  lcl: number;
  /** precipitable water, mm */
  pw: number;
  /** column smoke, mg/m² */
  smoke: number;
  /** sun altitude, degrees */
  sun: number;
};

/** 0 to 1: how much the low sun helps (golden hour best, below the horizon nothing). */
export const lightOf = (sun: number) =>
  sun < -1
    ? 0
    : sun <= 12
      ? 1
      : sun >= 40
        ? 0.35
        : 1 - ((sun - 12) / 28) * 0.65;

/** 0 to 1: low precipitation supercell odds, if storms form. */
export const lpOf = (x: StructureIn) =>
  f(x.cape, 500, 2500) *
  f(x.shear, 30, 55) *
  (1 - f(x.pw, 22, 38)) *
  f(x.lcl, 900, 1800);

export function structureScore(x: StructureIn): number {
  if (x.cape < 300 || x.cin < -150 || x.shear < 20) return 0;
  const build = 0.5 * f(x.shear, 25, 55) + 0.5 * f(x.cape, 500, 3000);
  const see =
    0.45 * f(x.lcl, 700, 1800) +
    0.3 * (1 - f(x.pw, 25, 50)) +
    0.25 * (1 - f(x.smoke, 20, 150));
  const score =
    100 * (0.35 * build + 0.35 * see + 0.3 * lightOf(x.sun)) + 15 * lpOf(x);
  return Math.min(100, score);
}

export const STRUCTURE_LEVELS = ["Hazy", "Visible", "Photogenic", "Mothership"];
