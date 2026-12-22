import { moonView, paintMoon } from "@/lib/sky/moonShade";
import { moonTexture } from "@/components/sky/MoonSphere";

const kept = new Map<string, HTMLCanvasElement>();
let asked = false;
let tex: Awaited<ReturnType<typeof moonTexture>> | null = null;

/**
 * NASA's moon at its real phase and tilt for a moment, as a picture `px` wide to draw on a canvas.
 * Null until the texture is in (the first few frames).
 */
export function paintedMoon(at: Date, px: number): HTMLCanvasElement | null {
  if (!tex) {
    if (!asked) {
      asked = true;
      moonTexture("page").then(
        (t) => (tex = t),
        () => (asked = false),
      );
    }
    return null;
  }
  const size = Math.max(32, Math.min(640, Math.round(px / 16) * 16));
  const key = `${size}|${Math.floor(at.getTime() / 600_000)}`;
  const had = kept.get(key);
  if (had) return had;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d")!;
  const img = g.createImageData(size, size);
  paintMoon(tex, size, moonView(at), img.data);
  g.putImageData(img, 0, 0);
  if (kept.size > 6) kept.clear();
  kept.set(key, c);
  return c;
}
