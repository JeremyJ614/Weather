/** West, south, east, north, in degrees. */
export type Box = [number, number, number, number];

/** The box around a shape, to a hundredth of a degree; null for one with no points. */
export function boxOf(g: { type: string; coordinates?: unknown }): Box | null {
  let w = 180,
    s = 90,
    e = -180,
    n = -90;
  const walk = (c: unknown) => {
    if (!Array.isArray(c)) return;
    if (typeof c[0] === "number") {
      const [x, y] = c as number[];
      w = Math.min(w, x);
      e = Math.max(e, x);
      s = Math.min(s, y);
      n = Math.max(n, y);
    } else c.forEach(walk);
  };
  walk(g.coordinates);
  const r = (v: number) => Math.round(v * 100) / 100;
  return w > e ? null : [r(w), r(s), r(e), r(n)];
}

/**
 * Where a screen about one warning looks: the warning's own polygon, or, for a warning drawn by
 * county, the newest shape of its kind on the map. The map's feed runs from the mildest warning to
 * the worst (so the worst draws on top), which makes its first shape the wrong one to look at.
 */
export function aimAt(
  top: { event: string; box?: Box | null } | null,
  shapes: { geometry: GeoJSON.Geometry; properties: { event: string } }[],
): Box | null {
  if (top?.box) return top.box;
  const same = top
    ? shapes.filter((f) => f.properties.event === top.event)
    : [];
  const f = same[same.length - 1] ?? shapes[shapes.length - 1];
  return f ? boxOf(f.geometry) : null;
}
