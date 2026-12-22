/**
 * An SVG path's rings as polygons with their holes. SVG fills by winding: a ring drawn the other
 * way round inside another cuts a hole in it (SPC cuts each higher risk level out of the one
 * below), and a ring inside that hole is land again. A map layer has to be told which is which:
 * with every ring filled on its own, the level below showed through and tinted the one above
 * (one risk level in two colors, bug 461).
 */
type Ring = number[][];

const doubleArea = (r: Ring) => {
  let a = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++)
    a += r[j][0] * r[i][1] - r[i][0] * r[j][1];
  return a;
};
const boxOf = (r: Ring) => {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of r) {
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  return [x0, y0, x1, y1];
};
const holds = (r: Ring, x: number, y: number) => {
  let on = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i];
    const [xj, yj] = r[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi)
      on = !on;
  }
  return on;
};

/** Rings (closed or not) as polygons: the outer ring first, then the holes cut out of it. */
export function ringsToPolygons(rings: Ring[], evenOdd = false): Ring[][] {
  const all = rings
    .filter((r) => r.length > 2)
    .map((r) => {
      const a = r[0];
      const b = r[r.length - 1];
      const ring = a[0] === b[0] && a[1] === b[1] ? r : [...r, a];
      const area = doubleArea(ring);
      return { ring, turn: Math.sign(area), size: Math.abs(area) };
    });
  if (all.length < 2) return all.map((r) => [r.ring]);
  const list = all
    .map((r, at) => ({ ...r, at, box: boxOf(r.ring) }))
    .sort((a, b) => b.size - a.size || a.at - b.at);
  const polys: { at: number; rings: Ring[] }[] = [];
  /** The polygon each filled ring belongs to, for the holes cut out of it. */
  const owner = new Map<number, { at: number; rings: Ring[] }>();
  list.forEach((r, i) => {
    // Rings may touch at a corner, so a few edge middles vote on who holds whom.
    const step = Math.max(1, Math.floor((r.ring.length - 1) / 5));
    const probe: number[][] = [];
    for (let k = 0; k + 1 < r.ring.length && probe.length < 5; k += step)
      probe.push([
        (r.ring[k][0] + r.ring[k + 1][0]) / 2,
        (r.ring[k][1] + r.ring[k + 1][1]) / 2,
      ]);
    let turns = 0;
    let depth = 0;
    let parent = -1;
    for (let j = 0; j < i; j++) {
      const p = list[j];
      if (
        r.box[0] < p.box[0] ||
        r.box[1] < p.box[1] ||
        r.box[2] > p.box[2] ||
        r.box[3] > p.box[3]
      )
        continue;
      const votes = probe.filter(([x, y]) => holds(p.ring, x, y)).length;
      if (votes * 2 <= probe.length) continue;
      turns += p.turn;
      depth += 1;
      if (owner.has(j)) parent = j;
    }
    const out = evenOdd ? depth % 2 === 1 : turns !== 0;
    const inn = evenOdd ? depth % 2 === 0 : turns + r.turn !== 0;
    if (inn && !out) {
      const poly = { at: r.at, rings: [r.ring] };
      polys.push(poly);
      owner.set(i, poly);
    } else if (out && !inn && parent >= 0)
      owner.get(parent)!.rings.push(r.ring);
  });
  // As drawn, so overlapping shapes keep their order.
  return polys.sort((a, b) => a.at - b.at).map((p) => p.rings);
}
