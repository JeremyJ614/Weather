/** The words engraved on the stand: the badge's name, and its tier under it. */
type Pen = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;
const W = 1500;
const H = 220;

/** Loads the two engraving fonts (capitals only, 13 kB together). */
export async function engravers(set: FontFaceSet, base = "/badges/") {
  await Promise.all(
    (
      [
        ["Globe Slab", "slab.woff2"],
        ["Globe Black", "black.woff2"],
      ] as const
    ).map(async ([name, file]) => {
      const f = new FontFace(name, `url(${base}${file})`);
      await f.load();
      set.add(f);
    }),
  );
}

export function engrave<T extends OffscreenCanvas | HTMLCanvasElement>(
  cv: T,
  name: string,
  tier: string,
) {
  cv.width = W;
  cv.height = H;
  const c = cv.getContext("2d") as Pen;
  c.fillStyle = "#000";
  c.fillRect(0, 0, W, H);
  c.fillStyle = "#fff";
  c.filter = "blur(1.4px)";
  c.textBaseline = "alphabetic";
  c.textAlign = "center";
  let px = 106;
  const top = name.toUpperCase();
  c.font = `${px}px "Globe Slab", serif`;
  px = Math.min(px, (px * (W - 150)) / Math.max(1, c.measureText(top).width));
  c.font = `${px}px "Globe Slab", serif`;
  c.fillText(top, W / 2, 78 + px * 0.36);
  // The tier, letters set apart.
  c.font = `46px "Globe Black", sans-serif`;
  c.textAlign = "left";
  const low = [...tier.toUpperCase()];
  const gap = 18;
  let x =
    W / 2 -
    (low.reduce((s, ch) => s + c.measureText(ch).width + gap, 0) - gap) / 2;
  for (const ch of low) {
    c.fillText(ch, x, 188);
    x += c.measureText(ch).width + gap;
  }
  return cv;
}
