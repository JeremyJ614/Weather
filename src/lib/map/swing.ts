/**
 * The temperature swing video's colors: degrees F of change from the same time of day on the
 * first forecast day, one step per color, for a drop (cold) and a rise (warm). A place that hardly
 * changed (under 2 degrees) stays clear. Admin → Map & data colors can change each one
 * (`tv:swing:cold:N`, `tv:swing:warm:N`).
 */
export const SWING_COLD: [number, string][] = [
  [2, "#a9d6f5"],
  [5, "#7dbcf2"],
  [10, "#4f9bf2"],
  [15, "#3d73e6"],
  [20, "#3347c9"],
  [30, "#4a2fb0"],
  [40, "#7a1fa0"],
];
export const SWING_WARM: [number, string][] = [
  [2, "#f4dd9a"],
  [5, "#f5c06a"],
  [10, "#f59a4a"],
  [15, "#ee6a3a"],
  [20, "#dc3b3b"],
  [30, "#b81e4a"],
  [40, "#8a1560"],
];
