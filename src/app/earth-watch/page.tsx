import type { Metadata } from "next";
import { preload } from "react-dom";
import { seoMeta } from "@/lib/seo/copy";
import { getColors } from "@/lib/colors/server";
import { MODELS, rampColors } from "@/lib/models/render";
import type { Param } from "@/lib/models/params";
import { WIND } from "@/lib/earth/wind";
import { EarthWatch } from "./EarthWatch";

export const generateMetadata = (): Promise<Metadata> =>
  seoMeta(
    "/earth-watch",
    "Earth Watch",
    "What's happening on the whole planet right now: tropical cyclones, floods, wildfires, volcanoes and earthquakes with live clouds, radar, wind, rain, snow and ocean temperature on a 3D globe.",
  );

/** Earth Watch (post-launch A2, B10): the whole planet's weather and hazards on one globe. */
export default async function EarthWatchPage() {
  // The globe opens at once and its events load beside it, from a feed held at the edge for five
  // minutes, so the page itself is never rebuilt for them (free limits, 2026-12-22).
  preload("/api/earth-watch", { as: "fetch", crossOrigin: "anonymous" });
  const colors = await getColors().catch(() => undefined);
  // The wind's colors: the model viewer's wind scale, editable in admin → Map & data colors.
  const windRamp = rampColors({ ...WIND, cmap: "wind" } as Param, colors ?? {});
  return (
    <EarthWatch
      colors={colors}
      wind={{ tpl: MODELS.gfs.tpl!, ramp: windRamp }}
    />
  );
}
