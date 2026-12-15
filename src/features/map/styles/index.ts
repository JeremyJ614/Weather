import type { Colors } from "@/lib/colors/pick";
import { MAPBOX_STYLE, MAPLIBRE_STYLE, type MapProvider } from "../provider";
import { attachDots } from "./dots";
import { mapboxStyle } from "./mapbox";
import { maplibreStyle } from "./maplibre";
import { openStyle } from "./open";
import { isOpenStyle, type Spec, type StyleId, type StyleOpts } from "./types";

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
  if (isOpenStyle(id)) return openStyle(provider, id, colors, opts);
  return provider === "mapbox"
    ? mapboxStyle(id, colors, opts)
    : maplibreStyle(id, colors, opts);
}

/** What a style keeps doing after it loads (Dot Matrix loads its dots). Returns a cleanup. */
export function attachStyle(id: StyleId, map: unknown): () => void {
  if (id === "dot-matrix") return attachDots(map);
  return () => {};
}
