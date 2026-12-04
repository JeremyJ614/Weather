import { contours } from "d3-contour";

/**
 * Track probability (Model Spaghetti Lab): for each 0.25° cell, the share of ensemble members
 * whose center passes within 120 km (75 miles), each member counted once however long it
 * lingers. Sent back as smooth contour bands (GeoJSON), which draw on the globe as well as the
 * flat map (Mapbox's globe leaves image sources out when zoomed far out).
 */
type In = { tracks: [lat: number, lon: number][][]; levels: number[] };
export type ProbOut = {
  type: "FeatureCollection";
  features: {
    type: "Feature";
    properties: { k: number };
    geometry: { type: "MultiPolygon"; coordinates: number[][][][] };
  }[];
  max: number;
} | null;

const R = 120;
const KM = 111.2;
const merc = (lat: number) =>
  Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
const unmerc = (y: number) => (Math.atan(Math.sinh(y)) * 180) / Math.PI;

function build({ tracks, levels }: In): ProbOut {
  const all = tracks.flat();
  if (tracks.length < 2 || !all.length) return null;
  const pad = 1.6;
  let s = Math.min(...all.map((p) => p[0])) - pad;
  let n = Math.max(...all.map((p) => p[0])) + pad;
  const west = Math.min(...all.map((p) => p[1])) - pad * 1.6;
  const east = Math.max(...all.map((p) => p[1])) + pad * 1.6;
  s = Math.max(-80, s);
  n = Math.min(80, n);
  if (east - west > 160) return null;
  let cell = 0.25;
  while ((east - west) / cell > 480) cell *= 1.5;
  const w = Math.ceil((east - west) / cell);
  const dy = (cell * Math.PI) / 180;
  const yN = merc(n);
  const h = Math.ceil((yN - merc(s)) / dy);
  const south = unmerc(yN - h * dy);
  const rowLat = Float64Array.from({ length: h }, (_, r) =>
    unmerc(yN - (r + 0.5) * dy),
  );
  const count = new Uint16Array(w * h);
  const seen = new Int32Array(w * h);
  const rowOf = (lat: number) => (yN - merc(lat)) / dy;
  tracks.forEach((t, m) => {
    const stamp = m + 1;
    const mark = (lat: number, lon: number) => {
      const dLat = R / KM;
      const dLon = R / (KM * Math.max(0.2, Math.cos((lat * Math.PI) / 180)));
      const r0 = Math.max(0, Math.floor(rowOf(lat + dLat)));
      const r1 = Math.min(h - 1, Math.ceil(rowOf(lat - dLat)));
      const c0 = Math.max(0, Math.floor((lon - dLon - west) / cell));
      const c1 = Math.min(w - 1, Math.ceil((lon + dLon - west) / cell));
      const k = Math.cos((lat * Math.PI) / 180);
      for (let r = r0; r <= r1; r++) {
        const y = (rowLat[r] - lat) * KM;
        for (let c = c0; c <= c1; c++) {
          const i = r * w + c;
          if (seen[i] === stamp) continue;
          const x = (west + (c + 0.5) * cell - lon) * KM * k;
          if (x * x + y * y <= R * R) {
            seen[i] = stamp;
            count[i]++;
          }
        }
      }
    };
    for (let j = 0; j < t.length; j++) {
      const a = t[j];
      const b = t[j + 1];
      if (!b) {
        mark(a[0], a[1]);
        break;
      }
      const steps = Math.max(
        1,
        Math.ceil(
          Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])) / 0.15,
        ),
      );
      for (let q = 0; q < steps; q++)
        mark(
          a[0] + ((b[0] - a[0]) * q) / steps,
          a[1] + ((b[1] - a[1]) * q) / steps,
        );
    }
  });
  const v = new Float64Array(w * h);
  let max = 0;
  for (let i = 0; i < v.length; i++) {
    v[i] = (count[i] * 100) / tracks.length;
    if (v[i] > max) max = v[i];
  }
  // Grid corners to longitude and latitude (rows are Mercator-spaced).
  const geo = ([x, y]: number[]) => [
    +(west + x * cell).toFixed(3),
    +unmerc(yN - y * dy).toFixed(3),
  ];
  const features = contours()
    .size([w, h])
    .thresholds(levels)(Array.from(v))
    .filter((c) => c.coordinates.length)
    .map((c) => ({
      type: "Feature" as const,
      properties: { k: levels.indexOf(c.value) },
      geometry: {
        type: "MultiPolygon" as const,
        coordinates: c.coordinates.map((poly) =>
          poly.map((ring) => ring.map(geo)),
        ),
      },
    }));
  return { type: "FeatureCollection", features, max: Math.round(max) };
}

self.onmessage = (e: MessageEvent<In>) => {
  const out = build(e.data);
  (self as unknown as Worker).postMessage(out);
};
