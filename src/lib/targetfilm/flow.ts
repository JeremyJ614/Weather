/**
 * Which way the storms moved between two radar pictures (ZW5). Each block of the first picture is
 * looked for in the second one a little further on; blocks without rain take their neighbours'
 * answer. The film slides both pictures along it, so storms travel between scans instead of
 * blinking from one place to the next. Pure: palette indices in, a small field of steps out.
 */
export type Flow = {
  /** Blocks across and down, and the step at each one: right and down, in shares of the picture. */
  w: number;
  h: number;
  d: Float32Array;
};

/** Pixels of the picture in one cell the search works on, and cells between two blocks. */
const CELL = 4;
const STEP = 8;
/** Half a block's side, in cells. */
const HALF = 8;
/** Palette indices below this are drizzle and clutter (dBZ = -32 + index / 2). */
const FLOOR = 90;

/**
 * The picture in cells: how much stronger than drizzle the echo is, 0 to 1. `floor` is the least
 * worth following, in the picture's own steps.
 */
export function cells(a: Uint8Array, W: number, H: number, floor = FLOOR) {
  const w = Math.floor(W / CELL);
  const h = Math.floor(H / CELL);
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let j = 0; j < CELL; j += 2)
        for (let i = 0; i < CELL; i += 2) {
          const v = a[(y * CELL + j) * W + x * CELL + i];
          if (v > floor) s += v - floor;
        }
      out[y * w + x] = s / 400;
    }
  return { w, h, d: out };
}
export type Cells = ReturnType<typeof cells>;

/** `most`: the furthest a storm can have gone, in picture pixels. */
export function flowOf(a: Cells, b: Cells, most: number): Flow {
  const { w, h } = a;
  const R = Math.max(1, Math.min(14, Math.ceil(most / CELL)));
  const gw = Math.max(2, Math.round(w / STEP) + 1);
  const gh = Math.max(2, Math.round(h / STEP) + 1);
  const u = new Float32Array(gw * gh);
  const v = new Float32Array(gw * gh);
  const c = new Float32Array(gw * gh);
  const side = 2 * R + 1;
  const cost = new Float32Array(side * side);
  for (let gy = 0; gy < gh; gy++)
    for (let gx = 0; gx < gw; gx++) {
      const cx = Math.min(w - 1, gx * STEP);
      const cy = Math.min(h - 1, gy * STEP);
      const x0 = Math.max(0, cx - HALF);
      const x1 = Math.min(w - 1, cx + HALF);
      const y0 = Math.max(0, cy - HALF);
      const y1 = Math.min(h - 1, cy + HALF);
      let sum = 0;
      for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++) sum += a.d[y * w + x];
      if (sum < 2) continue;
      let best = Infinity;
      let still = 0;
      let bi = 0;
      let bj = 0;
      for (let j = -R; j <= R; j++)
        for (let i = -R; i <= R; i++) {
          let s = 0;
          for (let y = y0; y <= y1; y += 1) {
            const yy = y + j;
            if (yy < 0 || yy >= h) {
              for (let x = x0; x <= x1; x++) s += a.d[y * w + x];
              continue;
            }
            for (let x = x0; x <= x1; x++) {
              const xx = x + i;
              const q = xx < 0 || xx >= w ? 0 : b.d[yy * w + xx];
              s += Math.abs(a.d[y * w + x] - q);
            }
          }
          // Between two answers alike, the shorter way.
          s += 0.002 * sum * Math.hypot(i, j);
          cost[(j + R) * side + i + R] = s;
          if (!i && !j) still = s;
          if (s < best) {
            best = s;
            bi = i;
            bj = j;
          }
        }
      // Between cells: the bottom of the curve through the best one and its neighbours.
      const at = (i: number, j: number) => cost[(j + R) * side + i + R];
      const part = (l: number, m: number, r: number) => {
        const q = l - 2 * m + r;
        return q > 1e-6 ? Math.max(-0.5, Math.min(0.5, (l - r) / (2 * q))) : 0;
      };
      const fi =
        Math.abs(bi) < R ? part(at(bi - 1, bj), best, at(bi + 1, bj)) : 0;
      const fj =
        Math.abs(bj) < R ? part(at(bi, bj - 1), best, at(bi, bj + 1)) : 0;
      const k = gy * gw + gx;
      u[k] = bi + fi;
      v[k] = bj + fj;
      // Sure of it: much rain, and a match far better than standing still or than nothing.
      c[k] =
        Math.sqrt(sum) *
        Math.max(0.02, 1 - best / sum) *
        (still > best ? 1 : 0.6);
    }
  // Neighbours settle on one way together; empty blocks take it from the nearest rain.
  let nu = u;
  let nv = v;
  let nc = c;
  for (const s of [1.2, 2.4, 5]) {
    const bu = spread(nu, nc, gw, gh, s);
    const bv = spread(nv, nc, gw, gh, s);
    const bc = spread(null, nc, gw, gh, s);
    const top = bc.reduce((m, x) => Math.max(m, x), 0) || 1;
    const keep = s === 1.2 ? 0 : 1;
    const ou = new Float32Array(gw * gh);
    const ov = new Float32Array(gw * gh);
    const oc = new Float32Array(gw * gh);
    for (let i = 0; i < ou.length; i++) {
      const own = keep ? Math.min(1, nc[i] / (0.06 * top)) : 0;
      ou[i] = nu[i] * own + bu[i] * (1 - own);
      ov[i] = nv[i] * own + bv[i] * (1 - own);
      oc[i] = Math.max(keep * nc[i], bc[i]);
    }
    nu = ou;
    nv = ov;
    nc = oc;
  }
  const d = new Float32Array(gw * gh * 2);
  for (let i = 0; i < gw * gh; i++) {
    d[i * 2] = nu[i] / w;
    d[i * 2 + 1] = nv[i] / h;
  }
  return { w: gw, h: gh, d };
}

/** A blur weighted by how sure each block is (null: of the weights themselves). */
function spread(
  a: Float32Array | null,
  c: Float32Array,
  w: number,
  h: number,
  s: number,
) {
  const r = Math.ceil(s * 2.4);
  const k = Array.from({ length: 2 * r + 1 }, (_, i) =>
    Math.exp(-((i - r) ** 2) / (2 * s * s)),
  );
  const pass = (src: Float32Array, dx: number, dy: number) => {
    const out = new Float32Array(w * h);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        let t = 0;
        for (let i = -r; i <= r; i++) {
          const xx = x + dx * i;
          const yy = y + dy * i;
          if (xx >= 0 && xx < w && yy >= 0 && yy < h)
            t += src[yy * w + xx] * k[i + r];
        }
        out[y * w + x] = t;
      }
    return out;
  };
  const both = (src: Float32Array) => pass(pass(src, 1, 0), 0, 1);
  const sum = both(c);
  if (!a) {
    const all = k.reduce((x, y) => x + y, 0) ** 2;
    return sum.map((x) => x / all);
  }
  const top = both(a.map((x, i) => x * c[i]));
  return top.map((x, i) => (sum[i] > 1e-6 ? x / sum[i] : 0));
}
