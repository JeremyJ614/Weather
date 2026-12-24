import { alpha, easeIO, pip, type Frame } from "./pen";

/** How long one scene takes to push the last one off, in seconds. */
export const WIPE = 1.05;

/** The front's shape on the way across: it bows forward in the middle, as real ones do. */
function curve(f: Frame, k: number) {
  const reach = f.w * 0.16;
  const x = -reach + (f.w + reach * 2) * easeIO(k);
  return (y: number) => {
    const q = y / f.h;
    return (
      x +
      reach * 0.62 * Math.sin(Math.PI * (0.08 + q * 0.84)) -
      reach * 0.3 +
      f.w * 0.012 * Math.sin(q * 11 + 0.8)
    );
  };
}

/** The part of the picture the new scene has taken. Clip to it, then draw the new scene. */
export function taken(f: Frame, k: number) {
  const at = curve(f, k);
  const { g } = f;
  g.beginPath();
  g.moveTo(-10, -10);
  for (let y = -10; y <= f.h + 10; y += f.h / 30) g.lineTo(at(y), y);
  g.lineTo(-10, f.h + 10);
  g.closePath();
}

/** The front itself, with its teeth and the light it carries, over both scenes. */
export function sweep(f: Frame, k: number, warm: boolean) {
  const { g, look } = f;
  const at = curve(f, k);
  const color = warm ? look.hot : look.cold;
  const draw = () => {
    g.beginPath();
    for (let y = -20; y <= f.h + 20; y += f.h / 36)
      if (y < 0) g.moveTo(at(y), y);
      else g.lineTo(at(y), y);
  };
  g.save();
  g.lineCap = "round";
  // The air behind it, bright where it has just passed.
  g.globalCompositeOperation = "lighter";
  for (const [w, a] of [
    [f.w * 0.17, 0.05],
    [f.w * 0.09, 0.08],
    [f.w * 0.035, 0.16],
  ]) {
    g.save();
    g.translate(-w * 0.46, 0);
    draw();
    g.lineWidth = w;
    g.strokeStyle = alpha(color, a);
    g.stroke();
    g.restore();
  }
  g.globalCompositeOperation = "source-over";
  g.shadowColor = alpha(color, 0.9);
  g.shadowBlur = 34 * f.dots;
  draw();
  g.lineWidth = 11;
  g.strokeStyle = color;
  g.stroke();
  const gap = f.h / (f.tall ? 11 : 7);
  g.fillStyle = color;
  for (let y = gap * (0.5 - ((k * 2.2) % 1)); y < f.h + gap; y += gap) {
    const lean = Math.atan2(at(y + 8) - at(y - 8), 16);
    pip(g, at(y), y, f.w * 0.0215, Math.PI / 2 - lean, warm);
  }
  g.shadowBlur = 0;
  draw();
  g.lineWidth = 3;
  g.strokeStyle = "rgba(255,255,255,0.92)";
  g.stroke();
  g.restore();
}
