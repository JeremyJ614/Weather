import type { Kit, SceneCtx } from "../../core";
import { TERRAIN_SOURCE } from "@/features/map/styles/types";

/**
 * Real 3D ground under a map video (upgrade 12.3, zzw8:10): the basemap's own elevation, raised
 * more the farther away the camera is (true heights vanish on a map of several states), with the
 * light coming across it. `on` is the page's "3D ground" option; weaker phones stay flat.
 */
export const groundOn = (ctx: SceneCtx) =>
  ctx.opt.ground !== "off" && ctx.tier !== "low";

export function raiseGround(kit: Kit, ctx: SceneCtx, zoom: number) {
  if (!groundOn(ctx) || !ctx.ctl) return;
  const times = Math.min(7, Math.max(1, 2 ** ((8.4 - zoom) * 0.62)));
  ctx.ctl.terrain(true, times);
  if (kit.m.getSource(TERRAIN_SOURCE))
    kit.layer({
      id: "ground-light",
      type: "hillshade",
      source: TERRAIN_SOURCE,
      paint: {
        "hillshade-exaggeration": 0.62,
        "hillshade-illumination-direction": 300,
        "hillshade-shadow-color": "rgba(0,0,0,0.72)",
        "hillshade-highlight-color": "rgba(214,228,255,0.24)",
        "hillshade-accent-color": "rgba(0,0,0,0.2)",
      },
    });
}
/** Puts the ground back the way the page had it. */
export function lowerGround(ctx: SceneCtx) {
  if (!groundOn(ctx)) return;
  if (document.documentElement.dataset.tier !== "high") ctx.ctl?.terrain(false);
  else ctx.ctl?.terrain(true);
}
