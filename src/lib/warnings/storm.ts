/**
 * The three storm warnings' colors and the impact tag names, kept apart from the full warning
 * table (style.ts) so pages that only draw these load a few hundred bytes, not the whole list.
 */
export const STORM_COLOR = {
  "Tornado Warning": "#5b5ea6",
  "Severe Thunderstorm Warning": "#ffa500",
  "Flash Flood Warning": "#00a860",
} as const;

export const WARN_TAGS = [
  "emergency",
  "pds",
  "destructive",
  "considerable",
  "observed",
] as const;
export type WarnTag = (typeof WARN_TAGS)[number];
export const TAG_LABEL: Record<WarnTag, string> = {
  emergency: "Tornado / flash flood emergency",
  pds: "PDS (particularly dangerous)",
  destructive: "Destructive / catastrophic",
  considerable: "Considerable",
  observed: "Tornado observed",
};
