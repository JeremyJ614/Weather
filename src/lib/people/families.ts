/**
 * Warning families for People Under Warnings (W12A): the owner can count one kind of NWS
 * warning at a time (winter, flood, wind…) instead of every warning together. Pure.
 */
export const FAMILIES = {
  winter: {
    label: "Winter",
    test: /^(Winter Storm|Blizzard|Ice Storm|Lake Effect Snow|Snow Squall|Heavy Snow) Warning$/,
  },
  cold: {
    label: "Extreme Cold",
    test: /^(Extreme Cold|Wind Chill|Hard Freeze|Freeze|Cold Weather) Warning$/,
  },
  flood: { label: "Flood", test: /Flood Warning$/ },
  wind: {
    label: "Wind",
    test: /^(High Wind|Extreme Wind|Dust Storm|Blowing Dust) Warning$/,
  },
  heat: { label: "Heat", test: /Heat Warning$/ },
  fire: { label: "Fire", test: /^(Red Flag|Fire Weather|Fire) Warning$/ },
} as const;
export type Family = keyof typeof FAMILIES;
export const isFamily = (v: unknown): v is Family =>
  typeof v === "string" && v in FAMILIES;
export const inFamily = (event: string, f: Family) =>
  FAMILIES[f].test.test(event);
