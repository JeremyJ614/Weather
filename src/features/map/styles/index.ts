import type { Colors } from "@/lib/colors/pick";
import type { MapProvider } from "../provider";
import { attachDots } from "./dots";
import { mapboxStyle } from "./mapbox";
import { maplibreStyle } from "./maplibre";
import { openStyle } from "./open";
import { withRoads } from "./roads";
import { isOpenStyle, type Spec, type StyleId, type StyleOpts } from "./types";

export * from "./types";

/** The style document for a provider. */
export function buildStyle(
  provider: MapProvider,
  id: StyleId,
  colors: Colors | undefined,
  opts: StyleOpts = {},
): Spec {
  const spec = isOpenStyle(id)
    ? openStyle(provider, id, colors, opts)
    : provider === "mapbox"
      ? mapboxStyle(id, colors, opts)
      : maplibreStyle(id, colors, opts);
  // Every built style carries the road network, route numbers and state names (./roads).
  const full = withRoads(spec, opts.phone);
  return opts.flat ? flat(full) : full;
}

/** The style without its elevation: no hill shading, and no 3D ground to switch on. */
function flat(s: Spec): Spec {
  const hills = (id: unknown) => s.sources[String(id)]?.type === "raster-dem";
  return {
    ...s,
    layers: s.layers.filter((l) => !hills(l.source)),
    sources: Object.fromEntries(
      Object.entries(s.sources).filter(([id]) => !hills(id)),
    ),
  };
}

/** What a style keeps doing after it loads (Dot Matrix loads its dots). Returns a cleanup. */
export function attachStyle(id: StyleId, map: unknown): () => void {
  if (id === "dot-matrix") return attachDots(map);
  return () => {};
}
