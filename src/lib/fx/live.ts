/**
 * The live components (lists W6 and W7). Every one is on for everyone unless the owner switches it
 * off in Admin, Map & data colors, "Live components and motion". Visitors have no switch of their
 * own; reduced motion still keeps each one still. Stored inside app_config "warn_fx" as `live`.
 */
export const LIVE_IDS = [
  "spcMeter",
  "snowPile",
  "stormButton",
  "hail",
  "reportDrop",
  "routeTrail",
  "moon3d",
  "sunDome",
  "vortexTabs",
  "hodoDraw",
  "starBorder",
] as const;

export type LiveId = (typeof LIVE_IDS)[number];
export type LiveFx = Record<LiveId, boolean>;

export const LIVE_DEFAULT = Object.fromEntries(
  LIVE_IDS.map((id) => [id, true]),
) as LiveFx;

/** Reads the stored switches; only an explicit false turns one off, so new ones start on. */
export function cleanLive(v: unknown): LiveFx {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  return Object.fromEntries(
    LIVE_IDS.map((id) => [id, o[id] !== false]),
  ) as LiveFx;
}
