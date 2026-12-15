/** The SPC categorical outlook as the meter shows it. Colors match the Dashboard gauge. */
export const SPC_RISK = [
  {
    id: "TSTM",
    label: "Thunder",
    color: "#c1e9c1",
    say: "General thunderstorms are possible. Severe storms are not expected.",
  },
  {
    id: "MRGL",
    label: "Marginal",
    color: "#66a366",
    say: "Isolated severe storms possible.",
  },
  {
    id: "SLGT",
    label: "Slight",
    color: "#ffe066",
    say: "Scattered severe storms possible.",
  },
  {
    id: "ENH",
    label: "Enhanced",
    color: "#ffa366",
    say: "Numerous severe storms possible.",
  },
  {
    id: "MDT",
    label: "Moderate",
    color: "#e06666",
    say: "Widespread severe storms likely.",
  },
  {
    id: "HIGH",
    label: "High",
    color: "#ee99ee",
    say: "Widespread severe storms expected, some intense.",
  },
] as const;
export type RiskId = (typeof SPC_RISK)[number]["id"];

/** Needle angle in degrees (-90 far left, 90 far right) for a category index, or none (-90). */
export const needleAngle = (index: number | null) =>
  index === null || index < 0
    ? -90
    : -90 + (180 * (index + 0.5)) / SPC_RISK.length;

/** One step of a damped spring toward `to`; returns the new position and velocity. */
export function spring(
  x: number,
  v: number,
  to: number,
  dt: number,
  stiffness = 90,
  damping = 9,
): [number, number] {
  const a = stiffness * (to - x) - damping * v;
  const nv = v + a * dt;
  return [x + nv * dt, nv];
}

/** True once the spring has effectively stopped. */
export const settled = (x: number, v: number, to: number) =>
  Math.abs(to - x) < 0.05 && Math.abs(v) < 0.2;
