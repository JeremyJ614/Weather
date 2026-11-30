import type { Colors } from "@/lib/colors/pick";
import { MAPBOX_STYLE, MAPLIBRE_STYLE, type MapProvider } from "../provider";
import { attachDots } from "./dots";
import { mapboxStyle } from "./mapbox";
import { maplibreStyle } from "./maplibre";
import type { Spec, StyleId, StyleOpts } from "./types";

export * from "./types";

/** The style document (or, for Classic, the hosted style URL) for a provider. */
export function buildStyle(
  provider: MapProvider,
  id: StyleId,
  colors: Colors | undefined,
  opts: StyleOpts = {},
): Spec | string {
  if (id === "classic")
    return provider === "mapbox" ? MAPBOX_STYLE : MAPLIBRE_STYLE;
  return provider === "mapbox"
    ? mapboxStyle(id, colors, opts)
    : maplibreStyle(id, colors, opts);
}

/** What a style keeps doing after it loads (Dot Matrix loads its dots). Returns a cleanup. */
export function attachStyle(id: StyleId, map: unknown): () => void {
  if (id === "dot-matrix") return attachDots(map);
  return () => {};
}
