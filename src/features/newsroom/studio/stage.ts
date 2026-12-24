import type { CamLook, Layout } from "@/lib/newsroom/show";
import { Engine, type Scene } from "../engine";
import { alpha, easeIO, ramp, rr, SAFE, type Frame } from "../kit/pen";
import { strap } from "../kit/strap";
import { layoutOf } from "./layouts";
import type { Who } from "./presenter";

/** Puts the presenter and the graphics in one picture (Newsroom 9.2b). */

type Box = { x: number; y: number; w: number; h: number; r: number };
type Set = {
  graphic: Box;
  who: Box;
  /** How much of what is behind the presenter shows. */
  room: number;
  /** How much of the presenter shows. */
  on: number;
  /** Fills its box, or stands whole on the floor of the picture. */
  fill: number;
};
function setOf(
  l: Layout,
  W: number,
  H: number,
  o: CamLook,
  ratio: number,
): Set {
  const whole = { x: 0, y: 0, w: W, h: H, r: 0 };
  const right = o.pos >= 0;
  const tall = H > W;
  const base = { graphic: whole, room: 1, on: 1, fill: 1 };
  if (l === "full") return { ...base, who: whole };
  if (l === "two") {
    if (tall) {
      const g = H * 0.6;
      const w = (g * W) / H;
      return {
        ...base,
        who: { x: 40, y: 40, w: W - 80, h: H * 0.4 - 100, r: 34 },
        graphic: { x: (W - w) / 2, y: H - g - 30, w, h: g, r: 30 },
      };
    }
    const w = W * 0.66;
    const h = w * (H / W);
    const pw = W - w - 48 * 3;
    return {
      ...base,
      graphic: { x: right ? 48 : W - 48 - w, y: (H - h) / 2, w, h, r: 26 },
      who: { x: right ? 96 + w : 48, y: (H - 860) / 2, w: pw, h: 860, r: 30 },
    };
  }
  const box = tall
    ? { w: W * 0.38, h: W * 0.475, pad: 46, foot: 60 }
    : { w: 470, h: 588, pad: SAFE.x - 20, foot: 58 };
  const win: Box = {
    x: right ? W - box.pad - box.w : box.pad,
    y: H - box.foot - box.h,
    w: box.w,
    h: box.h,
    r: 32,
  };
  if (l === "window") return { ...base, who: win };
  if (l === "off") return { ...base, who: { ...win, y: win.y + 90 }, on: 0 };
  // Standing there: as tall as asked, feet at the bottom, as wide as the camera's picture.
  const h = H * (tall ? 0.66 : 1) * o.size;
  const w = h * ratio;
  return {
    ...base,
    room: 0,
    fill: 0,
    who: { x: W * (0.5 + o.pos) - w / 2, y: H - h, w, h, r: 0 },
  };
}
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const mixBox = (a: Box, b: Box, k: number): Box => ({
  x: mix(a.x, b.x, k),
  y: mix(a.y, b.y, k),
  w: mix(a.w, b.w, k),
  h: mix(a.h, b.h, k),
  r: mix(a.r, b.r, k),
});
/** How long the presenter takes to move from one place to the next. */
const MOVE = 0.85;

const spare = new WeakMap<
  object,
  { inner: HTMLCanvasElement; tiny: HTMLCanvasElement }
>();
/** A picture drawn to cover a box, faces kept in view. */
function cover(
  f: Frame,
  pic: CanvasImageSource,
  w: number,
  h: number,
  b: Box,
  flip: boolean,
) {
  const { g } = f;
  const s = Math.max(b.w / w, b.h / h);
  const [dw, dh] = [w * s, h * s];
  g.save();
  g.translate(b.x + b.w / 2, 0);
  if (flip) g.scale(-1, 1);
  g.drawImage(pic, -dw / 2, b.y + (b.h - dh) * 0.3, dw, dh);
  g.restore();
}

export function compose(
  engine: Engine,
  c: HTMLCanvasElement,
  list: Scene[],
  T: number,
  who: Who | null,
  crew: { who: string; role: string },
) {
  if (!who || !list.length) return engine.show(c, list, T);
  const { i, t } = Engine.at(list, T);
  const o = who.look;
  const [W, H] = [engine.size.w, engine.size.h];
  const [now, was] = [
    layoutOf(list[i], o.cut),
    i ? layoutOf(list[i - 1], o.cut) : null,
  ];
  const a = setOf(now, W, H, o, who.w / who.h);
  const k = was && was !== now ? easeIO(Math.min(1, t / MOVE)) : 1;
  const b = k < 1 && was ? setOf(was, W, H, o, who.w / who.h) : a;
  const G = mixBox(b.graphic, a.graphic, k);
  const P = mixBox(b.who, a.who, k);
  const room = mix(b.room, a.room, k);
  const on = mix(b.on, a.on, k);
  const boxed = G.w < W - 1;

  let f: Frame;
  if (boxed) {
    let own = spare.get(c);
    if (!own)
      spare.set(
        c,
        (own = {
          inner: document.createElement("canvas"),
          tiny: document.createElement("canvas"),
        }),
      );
    const { inner, tiny } = own;
    const dots = c.width / W;
    const [iw, ih] = [
      Math.round((W * dots * 0.7) / 2) * 2,
      Math.round((H * dots * 0.7) / 2) * 2,
    ];
    if (inner.width !== iw || inner.height !== ih)
      [inner.width, inner.height] = [iw, ih];
    engine.show(inner, list, T);
    f = engine.pen(c);
    // Behind both boxes: the board's own colors, far out of focus.
    if (tiny.width !== 24)
      [tiny.width, tiny.height] = [24, Math.round((24 * H) / W)];
    tiny.getContext("2d")!.drawImage(inner, 0, 0, tiny.width, tiny.height);
    const { g, look } = f;
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = "high";
    g.drawImage(tiny, -W * 0.1, -H * 0.1, W * 1.2, H * 1.2);
    g.fillStyle = alpha(look.deep, 0.62);
    g.fillRect(0, 0, W, H);
    const sheen = g.createLinearGradient(0, 0, W, H);
    sheen.addColorStop(0.15, alpha(look.accent, 0.1));
    sheen.addColorStop(0.5, alpha(look.accent, 0));
    sheen.addColorStop(0.9, alpha(look.second, 0.14));
    g.fillStyle = sheen;
    g.fillRect(0, 0, W, H);
    card(f, G, 1, () => g.drawImage(inner, G.x, G.y, G.w, G.h));
  } else {
    engine.show(c, list, T);
    f = engine.pen(c);
  }
  if (on <= 0.004) return;
  const { g } = f;
  g.save();
  g.globalAlpha = on;
  const cut = who.cut;
  if (room > 0.004 || !cut) {
    g.globalAlpha = on * (cut ? room : 1);
    card(f, P, P.r > 1 ? 1 : 0, () => {
      if (cut && o.cut === "green") {
        // A colored wall must never air: the studio is behind the presenter instead.
        const back = g.createLinearGradient(
          P.x,
          P.y,
          P.x + P.w * 0.6,
          P.y + P.h,
        );
        back.addColorStop(0, f.look.low);
        back.addColorStop(0.55, f.look.deep);
        back.addColorStop(1, f.look.shelf);
        g.fillStyle = back;
        g.fillRect(P.x, P.y, P.w, P.h);
        const glow = g.createRadialGradient(
          P.x + P.w * 0.5,
          P.y + P.h * 0.42,
          0,
          P.x + P.w * 0.5,
          P.y + P.h * 0.42,
          P.h * 0.7,
        );
        glow.addColorStop(0, alpha(f.look.second, 0.4));
        glow.addColorStop(1, alpha(f.look.second, 0));
        g.fillStyle = glow;
        g.fillRect(P.x, P.y, P.w, P.h);
        cover(f, cut, who.w, who.h, P, false);
      } else cover(f, who.pic, who.w, who.h, P, o.flip);
      if (P.r > 1 && !f.bare) plate(f, P, crew);
    });
  }
  if (cut && room < 0.996) {
    g.globalAlpha = on * (1 - room);
    // A soft shadow on the map puts them in the room with it.
    g.shadowColor = "rgba(0,0,0,0.5)";
    g.shadowBlur = 46 * f.dots;
    g.shadowOffsetX = (o.pos >= 0 ? -14 : 14) * f.dots;
    g.shadowOffsetY = 10 * f.dots;
    const s = P.h / who.h;
    g.drawImage(cut, P.x + (P.w - who.w * s) / 2, P.y, who.w * s, P.h);
  }
  g.restore();
  // The name comes up on the first board they are on, and whenever they fill the picture.
  const first = list.findIndex((x) => layoutOf(x, o.cut) !== "off") === i;
  if (!f.bare && (now === "full" || (now === "front" && first))) {
    const from = Math.max(k < 1 ? MOVE : 0, 0.7);
    const end = Math.min(list[i].secs - 0.5, from + 5.2);
    strap(
      f,
      crew.who,
      crew.role,
      ramp(from, from + 0.7, t) * (1 - ramp(end, end + 0.4, t)),
      {
        right: now === "front" && o.pos < 0,
      },
    );
  }
}
/** A picture in a rounded frame that floats. `k` is how much of the frame shows. */
function card(f: Frame, b: Box, k: number, draw: () => void) {
  const { g, look } = f;
  g.save();
  if (k) {
    g.save();
    g.shadowColor = "rgba(0,0,0,0.6)";
    g.shadowBlur = 50 * f.dots;
    g.shadowOffsetY = 18 * f.dots;
    rr(g, b.x, b.y, b.w, b.h, b.r);
    g.fillStyle = look.deep;
    g.fill();
    g.restore();
    rr(g, b.x, b.y, b.w, b.h, b.r);
    g.clip();
  }
  draw();
  g.restore();
  if (!k) return;
  g.save();
  const edge = g.createLinearGradient(b.x, b.y, b.x + b.w, b.y + b.h);
  edge.addColorStop(0, alpha(look.accent, 0.95));
  edge.addColorStop(0.45, alpha(look.ink, 0.22));
  edge.addColorStop(1, alpha(look.second, 0.8));
  g.strokeStyle = edge;
  g.lineWidth = 3.5;
  rr(g, b.x, b.y, b.w, b.h, b.r);
  g.stroke();
  g.restore();
}
/** The name on the foot of a window. */
function plate(f: Frame, b: Box, crew: { who: string; role: string }) {
  if (!crew.who) return;
  const { g, look } = f;
  const h = crew.role ? 132 : 100;
  const y = b.y + b.h - h;
  const shade = g.createLinearGradient(0, y - 40, 0, b.y + b.h);
  shade.addColorStop(0, alpha(look.deep, 0));
  shade.addColorStop(0.55, alpha(look.deep, 0.82));
  shade.addColorStop(1, alpha(look.deep, 0.94));
  g.fillStyle = shade;
  g.fillRect(b.x, y - 40, b.w, h + 40);
  const text = (
    s: string,
    size: number,
    at: number,
    ink: string,
    up: boolean,
  ) => {
    g.font = `${up ? 700 : 800} ${size}px ${f.font.display}`;
    g.fillStyle = ink;
    g.textAlign = "center";
    g.fillText(up ? s.toUpperCase() : s, b.x + b.w / 2, at, b.w - 40);
  };
  text(crew.who, 46, b.y + b.h - (crew.role ? 62 : 32), look.ink, false);
  if (crew.role) text(crew.role, 25, b.y + b.h - 28, look.accent, true);
  g.textAlign = "left";
}
