/**
 * Lightning Night (Social Corner video, Z2 12): the last few hours of NOAA's 15-minute lightning
 * strike-density frames over the lower 48, packed small enough to send to a phone. Pure helpers:
 * the route fetches the frames, these shrink them, measure them and describe how active the night was.
 */
export type Box = [number, number, number, number]; // west, south, east, north

/** Halves a grid's width and height, keeping the strongest class of each 2 by 2 block (-1 none). */
export function pool2(cls: Int8Array, w: number, h: number) {
  const pw = Math.ceil(w / 2);
  const ph = Math.ceil(h / 2);
  const out = new Int8Array(pw * ph).fill(-1);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const v = cls[y * w + x];
      const i = (y >> 1) * pw + (x >> 1);
      if (v > out[i]) out[i] = v;
    }
  return { cls: out, w: pw, h: ph };
}

/** Only the cells with lightning, as one flat list of [cell, class, cell, class, ...]. */
export function sparse(cls: Int8Array): number[] {
  const out: number[] = [];
  for (let i = 0; i < cls.length; i++) if (cls[i] >= 0) out.push(i, cls[i]);
  return out;
}

/** The other way: a flat [cell, class, ...] list back to a grid of `w` by `h` (-1 none). */
export function unsparse(c: number[], w: number, h: number): Int8Array {
  const out = new Int8Array(w * h).fill(-1);
  for (let i = 0; i + 1 < c.length; i += 2)
    if (c[i] >= 0 && c[i] < out.length) out[c[i]] = c[i + 1];
  return out;
}

/** Square miles with lightning in a grid over `box`, row 0 north: each lit cell's own ground area. */
export function areaSqMi(
  cls: Int8Array,
  w: number,
  h: number,
  box: Box,
): number {
  const dLat = (box[3] - box[1]) / h;
  const dLon = (box[2] - box[0]) / w;
  let total = 0;
  for (let y = 0; y < h; y++) {
    const lat = box[3] - (y + 0.5) * dLat;
    const cell = dLat * 69.1 * dLon * 69.1 * Math.cos((lat * Math.PI) / 180);
    let n = 0;
    for (let x = 0; x < w; x++) if (cls[y * w + x] >= 0) n++;
    total += n * cell;
  }
  return Math.round(total);
}

export type Activity = {
  word: string;
  tone: "quiet" | "active" | "busy" | "electric";
};

/** How the night rates, by the most square miles with lightning at once. */
export function activityOf(peakArea: number): Activity {
  if (peakArea >= 150_000) return { word: "ELECTRIC", tone: "electric" };
  if (peakArea >= 40_000) return { word: "BUSY", tone: "busy" };
  if (peakArea >= 4_000) return { word: "ACTIVE", tone: "active" };
  return { word: "QUIET", tone: "quiet" };
}
