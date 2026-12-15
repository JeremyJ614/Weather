/**
 * Rebuilds src/lib/lightning/county-grid.json: which county every 0.1 degree cell of the lower 48
 * sits in, on the same 590 by 260 grid the lightning frames use (box -125,24 to -66,50), so the
 * Lightning Leaderboard ranks counties with a table lookup instead of polygon tests. Counties do
 * not change, so run it only when the Census boundaries do:
 *   npx tsx scripts/build-county-grid.ts
 */
import { writeFileSync } from "node:fs";
import { CONUS, STATE_FIPS } from "../src/lib/map/areas";

const TIGER =
  "https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/State_County/MapServer/5";
const W = 590;
const H = 260;
const BOX = [-125, 24, -66, 50];
type Ring = number[][];
type Feat = {
  properties: { STATE: string; BASENAME: string };
  geometry: { type: string; coordinates: Ring[] | Ring[][] };
};

function inRing(x: number, y: number, ring: Ring) {
  let c = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi)
      c = !c;
  }
  return c;
}

async function main() {
  const abbr = new Map(Object.entries(STATE_FIPS).map(([a, f]) => [f, a]));
  const names: string[] = [];
  const grid = new Int16Array(W * H).fill(-1);
  for (const st of CONUS) {
    const q = `${TIGER}/query?where=${encodeURIComponent(`STATE='${STATE_FIPS[st]}'`)}&outFields=STATE,BASENAME&returnGeometry=true&maxAllowableOffset=0.01&geometryPrecision=4&outSR=4326&f=geojson`;
    const r = await fetch(q);
    if (!r.ok) throw new Error(`${st} ${r.status}`);
    const { features } = (await r.json()) as { features: Feat[] };
    for (const f of features) {
      const polys: Ring[][] =
        f.geometry.type === "Polygon"
          ? [f.geometry.coordinates as Ring[]]
          : (f.geometry.coordinates as Ring[][]);
      const id = names.length;
      names.push(`${f.properties.BASENAME}|${abbr.get(f.properties.STATE)}`);
      for (const poly of polys) {
        const xs = poly[0].map((p) => p[0]);
        const ys = poly[0].map((p) => p[1]);
        const x0 = Math.max(0, Math.floor((Math.min(...xs) - BOX[0]) / 0.1));
        const x1 = Math.min(W - 1, Math.ceil((Math.max(...xs) - BOX[0]) / 0.1));
        const y0 = Math.max(0, Math.floor((BOX[3] - Math.max(...ys)) / 0.1));
        const y1 = Math.min(H - 1, Math.ceil((BOX[3] - Math.min(...ys)) / 0.1));
        for (let y = y0; y <= y1; y++)
          for (let x = x0; x <= x1; x++) {
            const lon = BOX[0] + (x + 0.5) * 0.1;
            const lat = BOX[3] - (y + 0.5) * 0.1;
            // Even-odd over the polygon's rings: the first is the edge, the rest are holes.
            let inside = false;
            for (const ring of poly)
              if (inRing(lon, lat, ring)) inside = !inside;
            if (inside) grid[y * W + x] = id;
          }
      }
    }
    console.log(st, features.length);
  }
  // Runs of the same county along each row, as "id.length" in base 36 (id 0 is no county).
  const runs: string[] = [];
  let prev = -2;
  let len = 0;
  for (let i = 0; i <= grid.length; i++) {
    const v = i < grid.length ? grid[i] : -3;
    if (v === prev && i % W !== 0) len++;
    else {
      if (len) runs.push(`${(prev + 1).toString(36)}.${len.toString(36)}`);
      prev = v;
      len = 1;
    }
  }
  writeFileSync(
    "src/lib/lightning/county-grid.json",
    JSON.stringify({ box: BOX, w: W, h: H, names, runs: runs.join(",") }),
  );
  console.log("counties", names.length, "runs", runs.length);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
