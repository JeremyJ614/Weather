import type { GMap } from "./engine";

/** What every film does to the map it stands on. */
type Style =
  | {
      layers?: {
        id: string;
        type: string;
        source?: string;
        layout?: Record<string, unknown>;
      }[];
      sources?: Record<string, { type: string }>;
    }
  | undefined;
const styleOf = (m: GMap) => m.getStyle?.() as Style;

/** Switches the elevation layers off, and says which: a film would load hundreds of files for them. */
export function hideHills(m: GMap): string[] {
  const style = styleOf(m);
  const out: string[] = [];
  for (const l of style?.layers ?? [])
    if (
      style?.sources?.[l.source ?? ""]?.type === "raster-dem" &&
      l.layout?.visibility !== "none"
    ) {
      m.setLayoutProperty(l.id, "visibility", "none");
      out.push(l.id);
    }
  return out;
}

/** Place names `k` times their size (the page is drawn at a post's full size and seen on a phone). */
export function growLabels(m: GMap, k: number) {
  const grow = (v: unknown): unknown => {
    if (typeof v === "number") return v * k;
    if (Array.isArray(v)) {
      // Only the sizes of a zoom ramp grow, never its zooms.
      const from = v[0] === "interpolate" ? 4 : v[0] === "step" ? 2 : 0;
      if (from)
        return v.map((x, i) =>
          i >= from && (i - from) % 2 === 0 ? grow(x) : x,
        );
      if (v[0] === "case" || v[0] === "match")
        return v.map((x, i) =>
          i === v.length - 1 ||
          (v[0] === "case" ? i > 0 && i % 2 === 0 : i > 2 && i % 2 === 1)
            ? grow(x)
            : x,
        );
      return ["*", k, v];
    }
    if (v && typeof v === "object" && "stops" in v) {
      const s = v as { stops: [number, unknown][] };
      return { ...s, stops: s.stops.map(([z, x]) => [z, grow(x)]) };
    }
    return v;
  };
  for (const l of styleOf(m)?.layers ?? []) {
    if (l.type !== "symbol" || !l.layout?.["text-field"]) continue;
    try {
      m.setLayoutProperty(l.id, "text-size", grow(l.layout["text-size"] ?? 16));
    } catch {
      /* a size written some other way keeps its own */
    }
  }
}
