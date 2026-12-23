/** The StormSync Media logo for pictures and films drawn on the phone: loaded once, shared by all. */
let loading: Promise<HTMLImageElement | null> | null = null;

export function brandLogo(): Promise<HTMLImageElement | null> {
  return (loading ??= new Promise((ok) => {
    const img = new Image();
    img.onload = () => ok(img);
    // A share still gets made without it; the next one tries again.
    img.onerror = () => {
      loading = null;
      ok(null);
    };
    img.src = "/brand/sswx-logo-288.webp";
  }));
}

/** Draws the logo `h` tall from (x, y), the top corner named by `align`; returns the width it took. */
export function drawLogo(
  g: CanvasRenderingContext2D,
  img: HTMLImageElement | null | undefined,
  x: number,
  y: number,
  h: number,
  align: "left" | "center" | "right" = "left",
): number {
  if (!img) return 0;
  const w = (h * img.naturalWidth) / img.naturalHeight;
  const left = align === "left" ? x : align === "right" ? x - w : x - w / 2;
  g.save();
  g.globalAlpha = 1;
  g.shadowColor = "rgba(0,0,0,0.65)";
  g.shadowBlur = h * 0.12;
  g.imageSmoothingQuality = "high";
  g.drawImage(img, left, y, w, h);
  g.restore();
  return w;
}
