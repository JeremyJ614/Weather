/**
 * A chase's route redrawn with a few dozen points (Chase Log speed, W4B-17): stored with the
 * chase as an encoded polyline of [lat, lon] at 1e-4 degrees, so the list, the season stats and the
 * season map draw a route without loading the full track.
 */
export type Pt = [lat: number, lon: number];

const put = (n: number, out: string[]) => {
  let v = n < 0 ? ~(n << 1) : n << 1;
  while (v >= 0x20) {
    out.push(String.fromCharCode((0x20 | (v & 0x1f)) + 63));
    v >>= 5;
  }
  out.push(String.fromCharCode(v + 63));
};

export function encodeSketch(pts: Pt[]): string {
  const out: string[] = [];
  let a = 0;
  let o = 0;
  for (const [lat, lon] of pts) {
    const la = Math.round(lat * 1e4);
    const lo = Math.round(lon * 1e4);
    put(la - a, out);
    put(lo - o, out);
    a = la;
    o = lo;
  }
  return out.join("");
}

export function decodeSketch(s: string | null | undefined): Pt[] {
  if (!s) return [];
  const vals: number[] = [];
  let i = 0;
  while (i < s.length) {
    let shift = 0;
    let v = 0;
    let b: number;
    do {
      b = s.charCodeAt(i++) - 63;
      v |= (b & 0x1f) << shift;
      shift += 5;
    } while (b >= 0x20 && i <= s.length);
    vals.push(v & 1 ? ~(v >> 1) : v >> 1);
  }
  const out: Pt[] = [];
  let la = 0;
  let lo = 0;
  for (let j = 0; j + 1 < vals.length; j += 2) {
    la += vals[j];
    lo += vals[j + 1];
    out.push([la / 1e4, lo / 1e4]);
  }
  return out;
}

/** The route as an SVG path in a w x h box (equirectangular, fitted with a margin), or null when it has no length. */
export function sketchPath(pts: Pt[], w: number, h: number, pad = 4) {
  if (pts.length < 2) return null;
  let s = 90;
  let n = -90;
  let wl = 180;
  let e = -180;
  for (const [la, lo] of pts) {
    s = Math.min(s, la);
    n = Math.max(n, la);
    wl = Math.min(wl, lo);
    e = Math.max(e, lo);
  }
  const k = Math.cos((((s + n) / 2) * Math.PI) / 180);
  const dx = Math.max((e - wl) * k, 1e-6);
  const dy = Math.max(n - s, 1e-6);
  const f = Math.min((w - 2 * pad) / dx, (h - 2 * pad) / dy);
  const ox = (w - dx * f) / 2;
  const oy = (h - dy * f) / 2;
  const xy = pts.map(([la, lo]) => [ox + (lo - wl) * k * f, oy + (n - la) * f]);
  return {
    d: xy
      .map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`)
      .join(""),
    start: xy[0],
    end: xy[xy.length - 1],
  };
}
