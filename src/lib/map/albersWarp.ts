import { MAP_H, MAP_W, project, unproject } from "./usAlbers";

/**
 * Lays a picture drawn on our Albers canvas (975×610: the 7-day rain and snow totals, the TV's
 * national panels) onto a real map. The map draws in Web Mercator, so the picture is resampled:
 * for each Mercator pixel the lon/lat is turned into a canvas position and the color read
 * there (bilinear). The result is a plain image plus its four corners, ready for a map's
 * "image" source on any basemap (Admin → Maps, Jay's Social Corner).
 */
export type Corners = [
  [number, number],
  [number, number],
  [number, number],
  [number, number],
];
export type Warped = { canvas: HTMLCanvasElement; coordinates: Corners };

/** The lower 48 and a margin of Canada, Mexico and sea around it. */
export const WARP_BOX = { w: -127, e: -64, s: 22, n: 51.5 };

const R2D = 180 / Math.PI;
const mercY = (lat: number) =>
  Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
const latOf = (y: number) => (2 * Math.atan(Math.exp(y)) - Math.PI / 2) * R2D;

const CELL = 4;
const MW = Math.ceil(MAP_W / CELL);
const MH = Math.ceil(MAP_H / CELL);
let mask: Uint8Array | null = null;

/** 1 where a canvas cell belongs to the lower 48 (0 for the Alaska and Hawaii insets). */
function lowerMask() {
  if (mask) return mask;
  mask = new Uint8Array(MW * MH);
  for (let j = 0; j < MH; j++)
    for (let i = 0; i < MW; i++) {
      const q = unproject((i + 0.5) * CELL, (j + 0.5) * CELL);
      mask[j * MW + i] =
        q.lon > -130 && q.lon < -60 && q.lat > 20 && q.lat < 52 ? 1 : 0;
    }
  return mask;
}

/**
 * `src` is the picture (`sw`×`sh` pixels, covering the whole Albers canvas). `clip` is the
 * nation's outline in canvas units (`/api/maps/base`): what lies outside it stays clear.
 */
export function warpAlbers(
  src: CanvasImageSource,
  sw: number,
  sh: number,
  o: { width?: number; clip?: Path2D } = {},
): Warped {
  const box = WARP_BOX;
  const sc = document.createElement("canvas");
  sc.width = sw;
  sc.height = sh;
  const sg = sc.getContext("2d", { willReadFrequently: true })!;
  if (o.clip) {
    sg.scale(sw / MAP_W, sh / MAP_H);
    sg.clip(o.clip);
    sg.setTransform(1, 0, 0, 1, 0, 0);
  }
  sg.drawImage(src, 0, 0, sw, sh);
  const from = sg.getImageData(0, 0, sw, sh).data;

  const W = Math.max(256, Math.round(o.width ?? 1200));
  const y0 = mercY(box.n);
  const y1 = mercY(box.s);
  const H = Math.round((W * (y0 - y1)) / (((box.e - box.w) * Math.PI) / 180));
  const out = document.createElement("canvas");
  out.width = W;
  out.height = H;
  const og = out.getContext("2d")!;
  const img = og.createImageData(W, H);
  const to = img.data;
  const ok = lowerMask();
  const kx = sw / MAP_W;
  const ky = sh / MAP_H;
  for (let j = 0; j < H; j++) {
    const lat = latOf(y0 - ((j + 0.5) / H) * (y0 - y1));
    for (let i = 0; i < W; i++) {
      const lon = box.w + ((i + 0.5) / W) * (box.e - box.w);
      const p = project(lon, lat);
      if (p.x < 0 || p.y < 0 || p.x >= MAP_W || p.y >= MAP_H) continue;
      if (!ok[Math.floor(p.y / CELL) * MW + Math.floor(p.x / CELL)]) continue;
      // Bilinear, on premultiplied color so soft edges do not darken.
      const fx = Math.max(0, Math.min(sw - 1.001, p.x * kx - 0.5));
      const fy = Math.max(0, Math.min(sh - 1.001, p.y * ky - 0.5));
      const ix = Math.floor(fx);
      const iy = Math.floor(fy);
      const tx = fx - ix;
      const ty = fy - iy;
      const a = (iy * sw + ix) * 4;
      const b = a + 4;
      const c = a + sw * 4;
      const d = c + 4;
      const w00 = (1 - tx) * (1 - ty) * from[a + 3];
      const w10 = tx * (1 - ty) * from[b + 3];
      const w01 = (1 - tx) * ty * from[c + 3];
      const w11 = tx * ty * from[d + 3];
      const al = w00 + w10 + w01 + w11;
      if (al < 0.5) continue;
      const o4 = (j * W + i) * 4;
      to[o4] =
        (from[a] * w00 + from[b] * w10 + from[c] * w01 + from[d] * w11) / al;
      to[o4 + 1] =
        (from[a + 1] * w00 +
          from[b + 1] * w10 +
          from[c + 1] * w01 +
          from[d + 1] * w11) /
        al;
      to[o4 + 2] =
        (from[a + 2] * w00 +
          from[b + 2] * w10 +
          from[c + 2] * w01 +
          from[d + 2] * w11) /
        al;
      to[o4 + 3] = al;
    }
  }
  og.putImageData(img, 0, 0);
  return {
    canvas: out,
    coordinates: [
      [box.w, box.n],
      [box.e, box.n],
      [box.e, box.s],
      [box.w, box.s],
    ],
  };
}

/** A PNG object URL for a map's image source; call `revoke` when the scene goes. */
export async function warpedUrl(w: Warped): Promise<string | null> {
  const blob = await new Promise<Blob | null>((ok) =>
    w.canvas.toBlob(ok, "image/png"),
  );
  return blob ? URL.createObjectURL(blob) : null;
}
