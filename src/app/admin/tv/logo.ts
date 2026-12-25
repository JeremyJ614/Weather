/**
 * Partner logos for the TV's Partners ticker, prepared in the browser before upload:
 * optional background removal (flood fill from the edges over the background color, with a soft
 * feathered edge), trim to the logo itself, then resize so every logo sits the same height in the
 * ticker. Output is a transparent WebP (PNG where WebP can't be encoded), well under 2 MB.
 */
const WORK = 1200; // longest side worked on
const OUT_H = 160; // the ticker shows logos about 58 TV units tall; 160 px stays sharp on a 4K TV
const OUT_W = 720;

type Rgb = [number, number, number];

function edgeColor(d: Uint8ClampedArray, w: number, h: number): Rgb {
  // The most common color along the border (quantized), which is the background for logos on a card.
  const counts = new Map<
    number,
    { n: number; r: number; g: number; b: number }
  >();
  const add = (x: number, y: number) => {
    const i = (y * w + x) * 4;
    if (d[i + 3] < 128) return;
    const k = ((d[i] >> 4) << 8) | ((d[i + 1] >> 4) << 4) | (d[i + 2] >> 4);
    const c = counts.get(k) ?? { n: 0, r: 0, g: 0, b: 0 };
    c.n++;
    c.r += d[i];
    c.g += d[i + 1];
    c.b += d[i + 2];
    counts.set(k, c);
  };
  for (let x = 0; x < w; x++) {
    add(x, 0);
    add(x, h - 1);
  }
  for (let y = 0; y < h; y++) {
    add(0, y);
    add(w - 1, y);
  }
  let best = { n: 0, r: 255, g: 255, b: 255 };
  for (const c of counts.values()) if (c.n > best.n) best = c;
  return best.n
    ? [best.r / best.n, best.g / best.n, best.b / best.n]
    : [255, 255, 255];
}

/** Clears the background that touches the edges (so white inside a logo's letters stays). */
function removeBackground(img: ImageData) {
  const { data: d, width: w, height: h } = img;
  const bg = edgeColor(d, w, h);
  const dist = (i: number) =>
    Math.sqrt(
      (d[i] - bg[0]) ** 2 + (d[i + 1] - bg[1]) ** 2 + (d[i + 2] - bg[2]) ** 2,
    );
  const TOL = 42;
  const FEATHER = 70;
  const seen = new Uint8Array(w * h);
  const q = new Int32Array(w * h);
  let head = 0;
  let tail = 0;
  const push = (p: number) => {
    if (seen[p]) return;
    seen[p] = 1;
    q[tail++] = p;
  };
  for (let x = 0; x < w; x++) {
    push(x);
    push((h - 1) * w + x);
  }
  for (let y = 0; y < h; y++) {
    push(y * w);
    push(y * w + w - 1);
  }
  while (head < tail) {
    const p = q[head++];
    const i = p * 4;
    const dd = dist(i);
    if (d[i + 3] === 0 || dd < TOL) {
      d[i + 3] = 0;
      const x = p % w;
      const y = (p - x) / w;
      if (x > 0) push(p - 1);
      if (x < w - 1) push(p + 1);
      if (y > 0) push(p - w);
      if (y < h - 1) push(p + w);
    } else if (dd < FEATHER) {
      // Edge pixel: fade it so the logo doesn't keep a hard halo of the old background.
      d[i + 3] = Math.round((d[i + 3] * (dd - TOL)) / (FEATHER - TOL));
    }
  }
}

function trimBox(img: ImageData) {
  const { data: d, width: w, height: h } = img;
  let x0 = w,
    y0 = h,
    x1 = -1,
    y1 = -1;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++)
      if (d[(y * w + x) * 4 + 3] > 10) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
  if (x1 < 0) return { x: 0, y: 0, w, h };
  const pad = Math.round(Math.max(x1 - x0, y1 - y0) * 0.02);
  return {
    x: Math.max(0, x0 - pad),
    y: Math.max(0, y0 - pad),
    w: Math.min(w, x1 + pad + 1) - Math.max(0, x0 - pad),
    h: Math.min(h, y1 + pad + 1) - Math.max(0, y0 - pad),
  };
}

export async function prepareLogo(
  file: File,
  removeBg: boolean,
  /** The ticker's size unless a bigger one is asked for (a video's end card); never blown up. */
  big?: { w: number; h: number },
): Promise<{ blob: Blob; type: string; width: number; height: number }> {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, WORK / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * k));
  const h = Math.max(1, Math.round(bmp.height * k));
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.drawImage(bmp, 0, 0, w, h);
  bmp.close();
  const img = g.getImageData(0, 0, w, h);
  if (removeBg) removeBackground(img);
  g.putImageData(img, 0, 0);
  const box = trimBox(img);
  const s = big
    ? Math.min(big.h / box.h, big.w / box.w, 1)
    : Math.min(OUT_H / box.h, OUT_W / box.w, 4);
  const ow = Math.max(1, Math.round(box.w * s));
  const oh = Math.max(1, Math.round(box.h * s));
  const out = document.createElement("canvas");
  out.width = ow;
  out.height = oh;
  const og = out.getContext("2d")!;
  og.imageSmoothingQuality = "high";
  og.drawImage(c, box.x, box.y, box.w, box.h, 0, 0, ow, oh);
  const as = (type: string, q?: number) =>
    new Promise<Blob | null>((r) => out.toBlob(r, type, q));
  let blob = await as("image/webp", 0.92);
  let type = "image/webp";
  if (!blob || blob.type !== "image/webp") {
    blob = await as("image/png");
    type = "image/png";
  }
  if (!blob) throw new Error("This image couldn't be read.");
  return { blob, type, width: ow, height: oh };
}
