/**
 * Which moment each site radar product draws.
 *
 * Kept apart from the layer so the radar hook can read it without pulling the
 * layer's shaders into the first load: the layer, the Level II decoder and the
 * decompressor arrive only when someone asks for one radar's own scan (W4B-13).
 */
import type { Moment } from "./level2/format";

export type SiteProduct = "ref" | "vel" | "srv" | "cc";

/** Which moment each product draws. */
export const MOMENT_OF: Record<SiteProduct, Moment> = {
  ref: "REF",
  vel: "VEL",
  srv: "VEL",
  cc: "RHO",
};
