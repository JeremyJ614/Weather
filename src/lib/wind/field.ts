/**
 * The Wind Right Now (Jay's Social Corner, list W4): the lower 48's wind as one smooth field built
 * from what every airport weather station is reading this hour (about 2,500 of them). Pure, so it
 * is tested; the server fetches the stations and the scene draws the field as moving particles.
 */
export const BOX = [-126, 23.5, -65.5, 50.5] as const; // west, south, east, north
export const STEP = 1.75;
export const COLS = Math.round((BOX[2] - BOX[0]) / STEP) + 1;
export const ROWS = Math.round((BOX[3] - BOX[1]) / STEP) + 1;
export const KT_MPH = 1.15078;

export type Obs = {
  lon: number;
  lat: number;
  /** Sustained wind, knots, and the direction it blows FROM, degrees. */
  kt: number;
  dir: number;
  gustKt: number | null;
  name: string;
  st: string;
};
export type Grid = { cols: number; rows: number; u: number[]; v: number[] };

/** East and north parts of a wind (mph) from its speed in knots and the direction it comes from. */
export function components(kt: number, dir: number): [number, number] {
  const r = (dir * Math.PI) / 180;
  const s = kt * KT_MPH;
  return [-Math.sin(r) * s, -Math.cos(r) * s];
}

const km = (lon: number, lat: number, lon2: number, lat2: number) => {
  const dx =
    (lon2 - lon) * Math.cos(((lat + lat2) / 2) * (Math.PI / 180)) * 111.2;
  const dy = (lat2 - lat) * 111.2;
  return Math.hypot(dx, dy);
};

/** Where each grid node sits. */
export const nodeAt = (i: number): [number, number] => [
  BOX[0] + (i % COLS) * STEP,
  BOX[3] - Math.floor(i / COLS) * STEP,
];

/**
 * Each grid node takes the inverse distance weighted wind of its nearest stations within 400 km.
 * A node with no station that close (open ocean, Canada) is calm and flagged by a zero weight.
 */
export function buildGrid(obs: Obs[]): Grid {
  const u: number[] = [];
  const v: number[] = [];
  const pts = obs.map((o) => ({ ...o, c: components(o.kt, o.dir) }));
  for (let i = 0; i < COLS * ROWS; i++) {
    const [lon, lat] = nodeAt(i);
    const near: { d: number; c: [number, number] }[] = [];
    for (const p of pts) {
      if (Math.abs(p.lat - lat) > 4) continue;
      const d = km(lon, lat, p.lon, p.lat);
      if (d < 400) near.push({ d, c: p.c });
    }
    near.sort((a, b) => a.d - b.d);
    let su = 0;
    let sv = 0;
    let sw = 0;
    for (const n of near.slice(0, 8)) {
      const w = 1 / (n.d * n.d + 400);
      su += n.c[0] * w;
      sv += n.c[1] * w;
      sw += w;
    }
    u.push(sw ? Math.round((su / sw) * 10) / 10 : 0);
    v.push(sw ? Math.round((sv / sw) * 10) / 10 : 0);
  }
  return { cols: COLS, rows: ROWS, u, v };
}

/** The wind at a place: bilinear between the four nodes around it. */
export function sample(g: Grid, lon: number, lat: number): [number, number] {
  const fx = Math.min(g.cols - 1.001, Math.max(0, (lon - BOX[0]) / STEP));
  const fy = Math.min(g.rows - 1.001, Math.max(0, (BOX[3] - lat) / STEP));
  const x = Math.floor(fx);
  const y = Math.floor(fy);
  const tx = fx - x;
  const ty = fy - y;
  const at = (a: number[], dx: number, dy: number) =>
    a[(y + dy) * g.cols + x + dx];
  const mix = (a: number[]) =>
    at(a, 0, 0) * (1 - tx) * (1 - ty) +
    at(a, 1, 0) * tx * (1 - ty) +
    at(a, 0, 1) * (1 - tx) * ty +
    at(a, 1, 1) * tx * ty;
  return [mix(g.u), mix(g.v)];
}

/** Calm to roaring: the lower edge of each color band, in mph. */
export const BANDS = [0, 4, 9, 15, 22, 30, 40] as const;
export const bandOf = (mph: number) => {
  let b = 0;
  for (let i = 0; i < BANDS.length; i++) if (mph >= BANDS[i]) b = i;
  return b;
};

/** The four parts of the country a camera can visit (west, south, east, north). */
export const REGIONS = [
  { id: "west", name: "The West", box: [-125, 31.5, -104, 49] },
  { id: "plains", name: "The Plains", box: [-106, 27, -90, 49] },
  { id: "east", name: "Great Lakes and Northeast", box: [-92, 36, -67, 48] },
  { id: "south", name: "The South", box: [-100, 25, -75, 37] },
] as const;
export type Region = (typeof REGIONS)[number];

/** Average wind (mph) over the nodes inside a box that have stations near them. */
export function meanSpeed(g: Grid, box: readonly number[]) {
  let s = 0;
  let n = 0;
  for (let i = 0; i < g.u.length; i++) {
    const [lon, lat] = nodeAt(i);
    if (lon < box[0] || lon > box[2] || lat < box[1] || lat > box[3]) continue;
    const m = Math.hypot(g.u[i], g.v[i]);
    if (!m && !g.u[i] && !g.v[i]) continue;
    s += m;
    n++;
  }
  return n ? s / n : 0;
}

/** The three windiest regions, in west to east order so the camera travels one way. */
export function windiest(g: Grid, count = 3): (Region & { mph: number })[] {
  return REGIONS.map((r) => ({ ...r, mph: meanSpeed(g, r.box) }))
    .sort((a, b) => b.mph - a.mph)
    .slice(0, count)
    .sort((a, b) => a.box[0] - b.box[0] || a.box[1] - b.box[1]);
}

export type Gust = {
  mph: number;
  name: string;
  st: string;
  lon: number;
  lat: number;
};

/** The strongest gusts, no two within 250 km of each other, strongest first. */
export function topGusts(obs: Obs[], count = 6): Gust[] {
  const all = obs
    .filter((o) => o.gustKt != null)
    .map((o) => ({
      mph: Math.round((o.gustKt as number) * KT_MPH),
      name: o.name,
      st: o.st,
      lon: o.lon,
      lat: o.lat,
    }))
    .sort((a, b) => b.mph - a.mph);
  const out: Gust[] = [];
  for (const g of all) {
    if (out.length >= count) break;
    if (out.every((o) => km(o.lon, o.lat, g.lon, g.lat) > 250)) out.push(g);
  }
  return out;
}
