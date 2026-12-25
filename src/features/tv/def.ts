import type { SceneDef } from "./core";

/** What a screen's entry says about itself, without the code that plays it (the Social Corner's page). */

/** A screen's clip length for the options in force (`over` is what the owner changed). */
export const clipSecs = (
  d: SceneDef | undefined,
  over: Record<string, string> = {},
) => (typeof d?.clip === "function" ? d.clip({ ...d.opt, ...over }) : d?.clip);

/** "window": where the screen itself says (`--map-x`, `-y`, `-w`, `-h` on the picture). */
export type MapArea = "full" | "top" | "bottom" | "none" | "window";
/** Where the map sits for a screen in the design it is playing. */
export const mapArea = (
  d: Pick<SceneDef, "map" | "maps"> | undefined,
  look: unknown,
): MapArea | undefined => d && (d.maps?.[String(look)] ?? d.map);
