/**
 * A lat/lon field painted into an image the map can lay (Sky's aurora and star-gazing maps and the
 * aurora video): the rows are Mercator rows, so the picture lines up with the map at any zoom.
 */
export type Stop = { at: number; rgb: number[] };
export type Box = { lat0: number; lat1: number; lon0: number; lon1: number };

export const hex = (c: string) => {
  const n = parseInt(c.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
export const merc = (lat: number) =>
  Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));

/** The painted picture as a data URL (for an image source) and as the canvas itself (to animate). */
export function field(
  box: Box,
  W: number,
  H: number,
  sample: (lat: number, lon: number) => number | null,
  stops: Stop[],
  alpha: (v: number) => number,
) {
  const cv = document.createElement("canvas");
  cv.width = W;
  cv.height = H;
  const g = cv.getContext("2d");
  if (!g) return null;
  const img = g.createImageData(W, H);
  const top = merc(box.lat1);
  const bot = merc(box.lat0);
  for (let py = 0; py < H; py++) {
    const lat =
      (Math.atan(Math.sinh(top + ((py + 0.5) / H) * (bot - top))) * 180) /
      Math.PI;
    for (let px = 0; px < W; px++) {
      const lon = box.lon0 + ((px + 0.5) / W) * (box.lon1 - box.lon0);
      const v = sample(lat, lon);
      if (v == null || alpha(v) <= 0) continue;
      let i = 1;
      while (i < stops.length - 1 && v > stops[i].at) i++;
      const a = stops[i - 1];
      const b = stops[i];
      const f = Math.max(0, Math.min(1, (v - a.at) / (b.at - a.at || 1)));
      const o = (py * W + px) * 4;
      for (let k = 0; k < 3; k++)
        img.data[o + k] = Math.round(a.rgb[k] + (b.rgb[k] - a.rgb[k]) * f);
      img.data[o + 3] = alpha(v);
    }
  }
  g.putImageData(img, 0, 0);
  return {
    canvas: cv,
    url: cv.toDataURL("image/png"),
    coordinates: [
      [box.lon0, box.lat1],
      [box.lon1, box.lat1],
      [box.lon1, box.lat0],
      [box.lon0, box.lat0],
    ],
  };
}

/** NOAA OVATION's North American sector: 30–85°N, 170°W–50°W on a 1° grid (the same as `lib/aurora/data`). */
export const AURORA_SECTOR = { lat0: 30, lat1: 85, lon0: -170, lon1: -50 };

/** The oval's chance (percent) at any lat/lon, blended between the four grid points around it. */
export function ovationSampler(o: { w: number; h: number; grid: number[] }) {
  const S = AURORA_SECTOR;
  const at = (gy: number, gx: number) =>
    o.grid[
      Math.max(0, Math.min(o.h - 1, gy)) * o.w +
        Math.max(0, Math.min(o.w - 1, gx))
    ];
  return (lat: number, lon: number) => {
    const fy = lat - S.lat0;
    const fx = ((lon - S.lon0) / (S.lon1 - S.lon0)) * (o.w - 1);
    const y0 = Math.floor(fy);
    const x0 = Math.floor(fx);
    const ty = fy - y0;
    const tx = fx - x0;
    return (
      at(y0, x0) * (1 - ty) * (1 - tx) +
      at(y0, x0 + 1) * (1 - ty) * tx +
      at(y0 + 1, x0) * ty * (1 - tx) +
      at(y0 + 1, x0 + 1) * ty * tx
    );
  };
}
