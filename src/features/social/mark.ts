import { drawLogo } from "@/features/share/logo";
import { MARKS, stripWords, type BrandKit } from "@/lib/social/kit";

const had = new Map<string, Promise<HTMLImageElement | null>>();

/** The kit's logo, loaded once: the StormSync Media one, or the picture the owner uploaded. */
export function kitLogo(kit: BrandKit, big = false) {
  const src = kit.logo || `/brand/sswx-logo-${big ? 720 : 288}.webp`;
  let p = had.get(src);
  if (!p) {
    p = new Promise((ok) => {
      const img = new Image();
      // Asked for openly, or the canvas it is drawn on could not be saved.
      if (src.startsWith("https:")) img.crossOrigin = "anonymous";
      img.onload = () => ok(img);
      img.onerror = () => {
        had.delete(src);
        ok(null);
      };
      img.src = src;
    });
    had.set(src, p);
  }
  return p;
}

/** The strip on every frame: the logo and the names in the owner's corner, the map credits opposite. */
export function drawStrip(
  c: HTMLCanvasElement,
  kit: BrandKit,
  logo: HTMLImageElement | null,
  o: { own?: boolean; credits?: boolean } = {},
) {
  const g = c.getContext("2d")!;
  const k = c.width / 1080;
  // The owner's size, measured from the corner it sits in.
  const q = k * (MARKS.find((x) => x.id === kit.size)?.k ?? 1);
  const left = kit.corner === "bl";
  const top = kit.corner === "tr";
  const font = getComputedStyle(document.body).fontFamily;
  g.save();
  g.textBaseline = "alphabetic";
  const y0 = top ? 8 * k : c.height - 8 * k - 62 * q;
  const lw =
    o.own || !kit.logoOn
      ? 0
      : drawLogo(
          g,
          logo,
          left ? 12 * k : c.width - 12 * k,
          y0,
          62 * q,
          left ? "left" : "right",
        );
  const words = stripWords(kit).map((x) =>
    x.startsWith("@") ? x : x.toUpperCase(),
  );
  if (words.length) {
    g.font = `700 ${Math.round(13 * q)}px ${font}`;
    const t = words.join("  ·  ");
    const w = g.measureText(t).width + 26 * q;
    const x = left
      ? 16 * k + (lw ? lw + 2 * k : 0)
      : c.width - 16 * k - w - (lw ? lw + 2 * k : 0);
    const b = top ? y0 + 46 * q : c.height - 6 * k;
    g.fillStyle = "rgba(4,6,12,0.72)";
    g.beginPath();
    g.roundRect(x, b - 30 * q, w, 30 * q, 15 * q);
    g.fill();
    g.strokeStyle = kit.accent;
    g.globalAlpha = 0.8;
    g.lineWidth = 1.2 * q;
    g.stroke();
    g.globalAlpha = 1;
    g.fillStyle = kit.accent;
    g.fillText(t, x + 13 * q, b - 9 * q);
  }
  if (o.credits) {
    g.font = `500 ${Math.round(9.5 * k)}px ${font}`;
    g.fillStyle = "rgba(255,255,255,0.5)";
    g.textAlign = left ? "right" : "left";
    g.fillText(
      "Map data © OpenStreetMap contributors, NASA, NOAA, Mapbox, MapLibre",
      left ? c.width - 16 * k : 16 * k,
      c.height - 8 * k,
    );
  }
  g.restore();
}
