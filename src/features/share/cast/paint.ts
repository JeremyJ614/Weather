import type { Cast, CastKey, Mark, Reading, Shape, Warn } from "./types";

/**
 * Draws the broadcast share (ZW1): chamfered glass plates over the full-bleed map, a condensed
 * title with a lit edge, a clock whose digits roll, a gliding timeline, the key with the frame's
 * readings pinned to it. Everything that never changes is drawn once into its own layer, so a
 * film frame is a few blits and some text.
 */
type Ctx = CanvasRenderingContext2D & { letterSpacing?: string };
export type Look = {
  accent: string;
  text: string;
  muted: string;
  bg: string;
  /** Condensed capitals for titles and numbers; the theme's own body face for sentences. */
  disp: string;
  body: string;
  logo: HTMLImageElement | null;
};

const LIVE = "#ff4454";
const TAU = Math.PI * 2;

let art: Promise<HTMLImageElement | null> | null = null;
/** The logo at the size a 2160-pixel picture needs. */
const crest = () =>
  (art ??= new Promise((ok) => {
    const img = new Image();
    img.onload = () => ok(img);
    img.onerror = () => {
      art = null;
      ok(null);
    };
    img.src = "/brand/sswx-logo-720.webp";
  }));

/** The theme's colors and the faces, loaded. */
export async function getLook(): Promise<Look> {
  const root = getComputedStyle(document.documentElement);
  const v = (n: string, d: string) => root.getPropertyValue(n).trim() || d;
  const body = getComputedStyle(document.body).fontFamily;
  const disp = v("--ff-barlowc", v("--font-display", body));
  const [logo] = await Promise.all([
    crest(),
    ...[
      `800 90px ${disp}`,
      `700 30px ${disp}`,
      `600 30px ${disp}`,
      `600 20px ${body}`,
    ].map((f) => document.fonts.load(f, "AaZz 0189°").catch(() => {})),
  ]);
  return {
    logo,
    disp,
    body,
    accent: v("--accent", "#d9b76f"),
    text: v("--text", "#f2f2f5"),
    muted: v("--muted", "#9a9aa6"),
    bg: v("--bg", "#07080f"),
  };
}

const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
export const ease = (t: number) => 1 - (1 - clamp(t)) ** 3;
export const glide = (t: number) => {
  const x = clamp(t);
  return x * x * (3 - 2 * x);
};
const rgb = (hex: string): [number, number, number] => {
  const h = /^#[0-9a-f]{3}$/i.test(hex)
    ? hex.slice(1).replace(/./g, "$&$&")
    : hex.replace("#", "").slice(0, 6);
  const n = parseInt(h, 16);
  return Number.isNaN(n) ? [255, 255, 255] : [n >> 16, (n >> 8) & 255, n & 255];
};
const tint = (hex: string, a: number) => `rgba(${rgb(hex).join(",")},${a})`;
/** The key's color at a point along it. */
export function keyColor(colors: string[], at: number) {
  const x = clamp(at) * (colors.length - 1);
  const i = Math.min(colors.length - 2, Math.floor(x));
  if (i < 0) return colors[0];
  const [a, b] = [rgb(colors[i]), rgb(colors[i + 1])];
  return `rgb(${a.map((c, j) => Math.round(c + (b[j] - c) * (x - i))).join(",")})`;
}
/** A color bright enough to read as text on the dark plates: its hue kept, never washed out. */
function readable(c: string) {
  const [r, g, b] = (
    c.startsWith("rgb") ? c.match(/\d+/g)!.map(Number) : rgb(c)
  ).map((x) => x / 255);
  const hi = Math.max(r, g, b);
  const lo = Math.min(r, g, b);
  const span = hi - lo;
  const l = (hi + lo) / 2;
  const sat = span ? span / (1 - Math.abs(2 * l - 1)) : 0;
  if (sat < 0.12) return `hsl(0 0% ${Math.round(Math.max(0.78, l) * 100)}%)`;
  const h =
    hi === r
      ? ((g - b) / span + 6) % 6
      : hi === g
        ? (b - r) / span + 2
        : (r - g) / span + 4;
  // Blues and reds look darker than they measure.
  const floor = h > 3.4 && h < 5 ? 0.7 : h < 0.6 || h > 5.4 ? 0.63 : 0.56;
  return `hsl(${Math.round(h * 60)} ${Math.round(Math.max(sat, 0.8) * 100)}% ${Math.round(Math.max(floor, Math.min(l, 0.82)) * 100)}%)`;
}

const canvas = (w: number, h: number) => {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
};

/** Everything that differs from one film frame to the next. */
export type Shot = {
  map: HTMLCanvasElement;
  /** The frame before, fading out while `mix` runs 0 to 1. */
  from?: HTMLCanvasElement;
  mix: number;
  k: number;
  was: number;
  read: Reading;
  readWas: Reading;
  /** The playhead, 0 to 1. */
  pos: number;
  /** The design coming on, 0 to 1. */
  intro: number;
  /** Seconds since the film began, for the pulses. */
  sec: number;
};

/** Without a key the deck is one row less, and the map gets the room. */
export const deckBox = (s: Shape, c: Cast) => {
  const less = c.key || s.id === "wide" ? 0 : 88;
  return { ...s.deck, y: s.deck.y + less, h: s.deck.h - less };
};

export class Painter {
  readonly out: HTMLCanvasElement;
  private g: Ctx;
  private shade: HTMLCanvasElement;
  private head: HTMLCanvasElement | null = null;
  private deck: HTMLCanvasElement | null = null;
  private tiny = [canvas(1, 1), canvas(1, 1)];
  /** Where the clock ends and the timeline runs, in the deck's own units. */
  private lane = { x: 0, w: 0, y: 0 };
  private bar = { x: 0, w: 0, y: 0, h: 0 };
  /** The deck's place: shorter when the map has no key. */
  private box: { x: number; y: number; w: number; h: number };
  private probe = canvas(1, 1);
  /** How far the panel being painted has faded in: every alpha inside it counts from here. */
  private lit = 1;
  private sides = new Map<string, { dx: number; dy: number }>();
  private side: { dx: number; dy: number } | null = null;
  private cells: { x: number; w: number }[] = [];
  private paths: {
    path: Path2D;
    color: string;
    from: number;
    to?: number;
    hot: boolean;
  }[] = [];

  constructor(
    readonly look: Look,
    readonly shape: Shape,
    readonly cast: Cast,
    /** The frames in the film, in order. */
    readonly ks: number[],
    readonly scale: number,
    readonly plain: boolean,
    readonly credit: string,
    warns: Warn[],
    /** Outlines drawn on a wide view are finer. */
    private pen: number,
    private at: (lon: number, lat: number) => [number, number],
  ) {
    // Encoders want even sides.
    const even = (n: number) => Math.round((n * scale) / 2) * 2;
    this.out = canvas(even(shape.w), even(shape.h));
    this.g = this.out.getContext("2d", { alpha: false })! as Ctx;
    this.g.scale(scale, scale);
    this.paths = warns.map((w) => {
      const path = new Path2D();
      for (const ring of w.rings) {
        ring.forEach(([lon, lat], i) => {
          const [x, y] = at(lon, lat);
          if (i) path.lineTo(x, y);
          else path.moveTo(x, y);
        });
        path.closePath();
      }
      return {
        path,
        color: w.color,
        from: w.from,
        to: w.to,
        hot: /Tornado|Extreme/.test(w.event),
      };
    });
    this.box = deckBox(shape, cast);
    this.shade = this.drawShade();
    if (!plain) {
      this.head = this.drawHead();
      this.deck = this.drawDeck();
    }
  }

  /** A layer the size of a box, laid out in the same units. */
  private layer(w: number, h: number) {
    const c = canvas(w * this.scale, h * this.scale);
    const g = c.getContext("2d")! as Ctx;
    g.scale(this.scale, this.scale);
    return { c, g };
  }
  private font(g: Ctx, weight: number, size: number, track = 0, body = false) {
    g.font = `${weight} ${size}px ${body ? this.look.body : this.look.disp}`;
    g.letterSpacing = `${track}px`;
  }

  private drawShade() {
    const { w, h, pad } = this.shape;
    const { c, g } = this.layer(w, h);
    const down = (y0: number, y1: number, a: number) => {
      const l = g.createLinearGradient(0, y0, 0, y1);
      for (let i = 0; i <= 8; i++)
        l.addColorStop(i / 8, tint("#04060d", a * (1 - glide(i / 8))));
      g.fillStyle = l;
      g.fillRect(0, Math.min(y0, y1), w, Math.abs(y1 - y0));
    };
    if (this.plain) {
      down(0, 170, 0.9);
      down(h, h - 190, 0.8);
      return c;
    }
    down(0, pad.top * 1.55, 0.78);
    down(h, h - pad.bottom * 1.35, 0.9);
    const r = g.createRadialGradient(
      w / 2,
      h / 2,
      Math.min(w, h) * 0.42,
      w / 2,
      h / 2,
      Math.hypot(w, h) * 0.56,
    );
    r.addColorStop(0, "rgba(4,6,13,0)");
    r.addColorStop(1, "rgba(4,6,13,0.42)");
    g.fillStyle = r;
    g.fillRect(0, 0, w, h);
    return c;
  }

  /** A plate's outline: two opposite corners cut. */
  private cut(
    x: number,
    y: number,
    w: number,
    h: number,
    c: number,
    left = true,
  ) {
    const p = new Path2D();
    p.moveTo(x + (left ? c : 0), y);
    p.lineTo(x + w, y);
    p.lineTo(x + w, y + h - c);
    p.lineTo(x + w - c, y + h);
    p.lineTo(x, y + h);
    p.lineTo(x, y + (left ? c : 0));
    p.closePath();
    return p;
  }

  /** The dark glass, its brushed grain, its lit edge. */
  private plate(
    g: Ctx,
    [x, y, w, h]: [number, number, number, number],
    c: number,
    left = true,
  ) {
    const { accent, bg } = this.look;
    const p = this.cut(x, y, w, h, c, left);
    g.save();
    g.clip(p);
    const f = g.createLinearGradient(x, y, x + w * 0.35, y + h);
    f.addColorStop(0, tint(bg, 0.66));
    f.addColorStop(0.5, tint("#05070f", 0.8));
    f.addColorStop(1, tint("#05070f", 0.88));
    g.fillStyle = f;
    g.fillRect(x, y, w, h);
    const glow = g.createRadialGradient(x, y, 0, x, y, Math.max(w * 0.5, h));
    glow.addColorStop(0, tint(accent, 0.2));
    glow.addColorStop(1, tint(accent, 0));
    g.fillStyle = glow;
    g.fillRect(x, y, w, h);
    // Brushed grain, fading in toward the right.
    g.lineWidth = 1;
    for (let i = -h; i < w; i += 9) {
      g.strokeStyle = `rgba(255,255,255,${0.028 * clamp((i / w) * 1.4)})`;
      g.beginPath();
      g.moveTo(x + i, y + h);
      g.lineTo(x + i + h * 0.62, y);
      g.stroke();
    }
    // The top edge catches the light.
    const hi = g.createLinearGradient(0, y, 0, y + 26);
    hi.addColorStop(0, "rgba(255,255,255,0.14)");
    hi.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = hi;
    g.fillRect(x, y, w, 26);
    g.restore();
    const edge = g.createLinearGradient(x, y, x + w, y + h);
    edge.addColorStop(0, tint(accent, 0.95));
    edge.addColorStop(0.35, "rgba(255,255,255,0.28)");
    edge.addColorStop(0.75, "rgba(255,255,255,0.1)");
    edge.addColorStop(1, tint(accent, 0.7));
    g.strokeStyle = edge;
    g.lineWidth = 1.8;
    g.stroke(p);
    return p;
  }

  private drawHead() {
    const { shape: s, look: k, cast } = this;
    const { plate: p, y: top } = s.head;
    const H = p.y + p.h - top + 40;
    const { c, g } = this.layer(s.w, H);
    g.translate(0, -top);
    g.save();
    g.shadowColor = "rgba(0,0,0,0.6)";
    g.shadowBlur = 34 * this.scale;
    g.shadowOffsetY = 12 * this.scale;
    g.fillStyle = "rgba(4,6,13,0.5)";
    g.fill(this.cut(p.x, p.y, p.w, p.h, 30, false));
    g.restore();
    this.plate(g, [p.x, p.y, p.w, p.h], 30, false);
    // The lit rule under the title.
    g.save();
    const rule = g.createLinearGradient(p.x + 60, 0, p.x + p.w * 0.86, 0);
    rule.addColorStop(0, "#ffffff");
    rule.addColorStop(0.12, k.accent);
    rule.addColorStop(1, tint(k.accent, 0));
    g.strokeStyle = rule;
    g.lineWidth = 3.5;
    g.shadowColor = k.accent;
    g.shadowBlur = 16 * this.scale;
    g.beginPath();
    g.moveTo(p.x + 60, p.y + p.h);
    g.lineTo(p.x + p.w * 0.86, p.y + p.h);
    g.stroke();
    g.restore();

    const tx = p.x + 112;
    const room = p.x + p.w - 28 - tx;
    const title = cast.title.toUpperCase();
    let size = 82;
    this.font(g, 800, size, 0.5);
    while (size > 40 && g.measureText(title).width > room)
      this.font(g, 800, --size, 0.5);
    const base = p.y + 14 + 58 - (82 - size) * 0.16;
    g.save();
    g.shadowColor = tint(k.accent, 0.75);
    g.shadowBlur = 26 * this.scale;
    const fill = g.createLinearGradient(0, base - size * 0.72, 0, base);
    fill.addColorStop(0, "#ffffff");
    fill.addColorStop(0.62, "#ffffff");
    fill.addColorStop(1, k.accent);
    g.fillStyle = fill;
    g.fillText(title, tx, base);
    g.restore();
    let sub = 29;
    this.font(g, 600, sub, 1.4);
    const line = cast.sub.toUpperCase();
    while (sub > 18 && g.measureText(line).width > room)
      this.font(g, 600, --sub, 1.4);
    g.fillStyle = "rgba(255,255,255,0.8)";
    g.fillText(line, tx, p.y + p.h - 14);

    // The site, on the right over the plate.
    this.font(g, 700, 24, 3.4);
    g.textAlign = "right";
    g.shadowColor = "rgba(0,0,0,0.9)";
    g.shadowBlur = 12 * this.scale;
    g.fillStyle = k.accent;
    g.fillText("WEATHER.SSWX.SPACE", p.x + p.w + 3, p.y - 17);
    g.textAlign = "left";
    g.shadowBlur = 0;

    if (k.logo) {
      const lh = 184;
      const lw = (lh * k.logo.naturalWidth) / k.logo.naturalHeight;
      g.save();
      g.shadowColor = "rgba(0,0,0,0.85)";
      g.shadowBlur = 26 * this.scale;
      g.imageSmoothingQuality = "high";
      g.drawImage(k.logo, p.x + 88 - lw, top, lw, lh);
      g.restore();
    }
    return c;
  }

  /** The key: a glossy bar with its numbers and words. Returns nothing; its place is kept. */
  private drawKey(g: Ctx, key: CastKey, x: number, y: number, w: number) {
    const h = 26;
    let left = x;
    if (key.unit) {
      this.font(g, 700, 25, 0.6);
      g.fillStyle = this.look.accent;
      g.fillText(key.unit, x, y + 21);
      left = x + g.measureText(key.unit).width + 20;
    }
    const bw = x + w - left;
    this.bar = { x: left, w: bw, y, h };
    const p = new Path2D();
    p.moveTo(left + 9, y);
    p.lineTo(left + bw, y);
    p.lineTo(left + bw - 9, y + h);
    p.lineTo(left, y + h);
    p.closePath();
    g.save();
    g.shadowColor = "rgba(0,0,0,0.75)";
    g.shadowBlur = 12 * this.scale;
    const l = g.createLinearGradient(left, 0, left + bw, 0);
    const n = key.colors.length;
    if (key.ticks || n > 12)
      key.colors.forEach((c, i) => l.addColorStop(i / Math.max(1, n - 1), c));
    else
      // Words without numbers: a band each, melting into the next.
      key.colors.forEach((c, i) => {
        l.addColorStop(clamp((i + 0.16) / n), c);
        l.addColorStop(clamp((i + 0.84) / n), c);
      });
    g.fillStyle = l;
    g.fill(p);
    g.restore();
    g.save();
    g.clip(p);
    const gloss = g.createLinearGradient(0, y, 0, y + h);
    gloss.addColorStop(0, "rgba(255,255,255,0.5)");
    gloss.addColorStop(0.42, "rgba(255,255,255,0.06)");
    gloss.addColorStop(0.55, "rgba(0,0,0,0)");
    gloss.addColorStop(1, "rgba(0,0,0,0.38)");
    g.fillStyle = gloss;
    g.fillRect(left, y, bw, h);
    g.restore();
    g.strokeStyle = "rgba(255,255,255,0.38)";
    g.lineWidth = 1.3;
    g.stroke(p);
    let ty = y + h;
    if (key.ticks?.length) {
      const ts = key.ticks;
      ty += 27;
      let size = 24;
      const fits = () => {
        this.font(g, 700, size);
        const wide = ts.map((t) => g.measureText(String(t)).width);
        const gap = bw / Math.max(1, ts.length - 1);
        return wide.every((a, i) => !i || wide[i - 1] / 2 + a / 2 + 8 <= gap);
      };
      while (size > 13 && !fits()) size--;
      const skip = fits() ? 1 : 2;
      ts.forEach((t, i) => {
        if (i % skip && i !== ts.length - 1) return;
        const tx = left + (bw * i) / Math.max(1, ts.length - 1);
        g.fillStyle = "rgba(255,255,255,0.5)";
        g.fillRect(clamp(tx - 0.8, left, left + bw - 1.6), y + h, 1.6, 6);
        g.textAlign =
          i === 0 ? "left" : i === ts.length - 1 ? "right" : "center";
        g.fillStyle = "#ffffff";
        g.fillText(String(t).replace("-", "−"), tx, ty);
      });
    }
    if (key.words?.length) {
      const ws = key.words;
      const cell = bw / ws.length;
      ty += key.ticks ? 25 : 28;
      let size = key.ticks ? 21 : 24;
      this.font(g, 600, size, 1);
      while (
        size > 13 &&
        ws.some((t) => g.measureText(t.toUpperCase()).width > cell - 10)
      )
        this.font(g, 600, --size, 1);
      g.textAlign = "center";
      g.fillStyle = "rgba(255,255,255,0.72)";
      ws.forEach((t, i) =>
        g.fillText(t.toUpperCase(), left + cell * (i + 0.5), ty),
      );
    }
    g.textAlign = "left";
    g.letterSpacing = "0px";
  }

  /** The timeline's track, a tick per frame, and what its ends or its days are called. */
  private drawLane(g: Ctx, x: number, y: number, w: number) {
    const { cast, ks } = this;
    this.lane = { x, w, y };
    g.fillStyle = "rgba(255,255,255,0.15)";
    g.beginPath();
    g.roundRect(x, y - 3.5, w, 7, 3.5);
    g.fill();
    const n = ks.length;
    const px = (i: number) => x + (n > 1 ? (w * i) / (n - 1) : w);
    g.fillStyle = "rgba(255,255,255,0.4)";
    if (n <= 60)
      for (let i = 0; i < n; i++) g.fillRect(px(i) - 0.8, y + 8, 1.6, 6);
    const t0 = cast.time(ks[0]).getTime();
    const t1 = cast.time(ks[n - 1]).getTime();
    this.font(g, 700, 21, 1.6);
    g.fillStyle = "rgba(255,255,255,0.66)";
    const base = y + 35;
    const days: [string, number, number][] = [];
    if (t1 - t0 > 20 * 3_600_000) {
      // Each local day gets its name under its stretch, with a taller mark at midnight.
      const d = new Date(t0);
      let from = t0;
      while (from < t1) {
        const name = d
          .toLocaleDateString("en-US", { weekday: "short" })
          .toUpperCase();
        d.setHours(24, 0, 0, 0);
        const to = Math.min(t1, d.getTime());
        days.push([
          name,
          x + (w * (from - t0)) / (t1 - t0),
          x + (w * (to - t0)) / (t1 - t0),
        ]);
        from = to;
      }
      g.textAlign = "center";
      for (const [name, a, b] of days) {
        if (a > x + 1) {
          g.save();
          g.fillStyle = "rgba(255,255,255,0.7)";
          g.fillRect(a - 1, y - 11, 2, 32);
          g.restore();
        }
        const short = days.length > 9 ? name.slice(0, 1) : name;
        if (b - a > g.measureText(short).width + 6)
          g.fillText(short, (a + b) / 2, base);
      }
    } else if (n > 1) {
      g.fillText(cast.tag(ks[0]), x, base);
      g.textAlign = "right";
      g.fillText(cast.tag(ks[n - 1]), x + w, base);
    }
    g.textAlign = "left";
    g.letterSpacing = "0px";
  }

  private drawDeck() {
    const { shape: s, cast, look: k, box: d } = this;
    const { c, g } = this.layer(s.w, s.h - d.y + 20);
    // The layer starts 20 above the deck, so its glow has room.
    g.translate(d.x, 20);
    g.save();
    g.shadowColor = "rgba(0,0,0,0.6)";
    g.shadowBlur = 40 * this.scale;
    g.shadowOffsetY = 14 * this.scale;
    g.fillStyle = "rgba(4,6,13,0.5)";
    g.fill(this.cut(0, 0, d.w, d.h, 28));
    g.restore();
    this.plate(g, [0, 0, d.w, d.h], 28);
    const wide = s.id === "wide";
    const x = 30;
    const w = d.w - 60;
    const divide = (dx: number, y0: number, y1: number) => {
      const l = g.createLinearGradient(0, y0, 0, y1);
      l.addColorStop(0, tint(k.accent, 0));
      l.addColorStop(0.5, tint(k.accent, 0.85));
      l.addColorStop(1, tint(k.accent, 0));
      g.strokeStyle = l;
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(dx + 9, y0);
      g.lineTo(dx - 9, y1);
      g.stroke();
    };
    if (wide) {
      this.cells = [
        { x: 1320, w: 240 },
        { x: 1590, w: 220 },
      ];
      divide(424, 26, d.h - 26);
      divide(1284, 26, d.h - 26);
      this.drawLane(g, 466, cast.key ? 40 : 88, 780);
      if (cast.key) this.drawKey(g, cast.key, 466, 102, 780);
    } else {
      this.cells = [
        { x: 470, w: 262 },
        { x: 756, w: 226 },
      ];
      divide(438, 26, 142);
      // A key without words leaves a line of room: the rows breathe instead.
      const more = !cast.key || cast.key.words ? 0 : 7;
      this.drawLane(g, x, 180 + more, w);
      if (cast.key) this.drawKey(g, cast.key, x, 240 + more * 2.3, w);
    }
    // Credits, under the plate.
    this.font(g, 600, 17, 0.4, true);
    g.fillStyle = "rgba(255,255,255,0.62)";
    g.shadowColor = "rgba(0,0,0,0.9)";
    g.shadowBlur = 6 * this.scale;
    let size = 17;
    while (size > 11 && g.measureText(this.credit).width > d.w)
      this.font(g, 600, --size, 0.2, true);
    g.fillText(this.credit, 2, d.h + 28);
    g.shadowBlur = 0;
    return c;
  }

  /** The map behind a plate, melted into frosted glass. */
  private frost(p: Path2D, x: number, y: number, w: number, h: number) {
    const { g, scale, tiny } = this;
    const [a, b] = tiny;
    const size = (c: HTMLCanvasElement, k: number) => {
      const [cw, ch] = [Math.ceil((w * scale) / k), Math.ceil((h * scale) / k)];
      if (c.width !== cw || c.height !== ch) {
        c.width = cw;
        c.height = ch;
      }
      const cg = c.getContext("2d")!;
      cg.imageSmoothingQuality = "high";
      return cg;
    };
    const ga = size(a, 8);
    ga.drawImage(
      this.out,
      x * scale,
      y * scale,
      w * scale,
      h * scale,
      0,
      0,
      a.width,
      a.height,
    );
    const gb = size(b, 28);
    gb.drawImage(a, 0, 0, b.width, b.height);
    ga.drawImage(b, 0, 0, a.width, a.height);
    g.save();
    g.clip(p);
    g.imageSmoothingQuality = "high";
    g.drawImage(a, x, y, w, h);
    g.restore();
  }

  /** Text whose changed characters roll up into the new ones; digits keep one width. */
  private roll(
    from: string,
    to: string,
    p: number,
    x: number,
    y: number,
    size: number,
  ) {
    const { g } = this;
    this.font(g, 800, size);
    const wide = (c: string) => g.measureText(c).width;
    const put = (c: string, cx: number, cy: number, a: number) => {
      if (a <= 0) return;
      g.globalAlpha = Math.min(1, a) * this.lit;
      g.fillText(c, cx, cy);
    };
    let cx = x;
    const same = from.length === to.length && p < 1;
    for (let i = 0; i < to.length; i++) {
      const c = to[i];
      if (!same || from[i] === c) {
        put(c, cx, y, same || p >= 1 ? 1 : p);
        cx += wide(c);
        continue;
      }
      const e = glide(p * 1.15 - i * 0.03);
      put(from[i], cx, y - size * 0.5 * e, 1 - e * 1.4);
      put(c, cx, y + size * 0.5 * (1 - e), e * 1.4 - 0.4);
      // The row closes up as one digit's width becomes the other's.
      cx += wide(from[i]) + (wide(c) - wide(from[i])) * e;
    }
    g.globalAlpha = this.lit;
    return cx - x;
  }

  private clock(k: number) {
    return this.cast
      .time(k)
      .toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  }
  private date(k: number) {
    const d = this.cast.time(k);
    const zone =
      new Intl.DateTimeFormat("en-US", { timeZoneName: "short" })
        .formatToParts(d)
        .find((x) => x.type === "timeZoneName")?.value ?? "";
    return `${d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", ...(d.getFullYear() !== new Date().getFullYear() && { year: "numeric" }) })} ${/^GMT|^UTC/.test(zone) ? "" : zone}`
      .trim()
      .toUpperCase();
  }

  /** Warnings: a dark casing, the official color, a glow; a new one flashes on. */
  private warnings(now: number, sec: number) {
    const { g, pen } = this;
    g.lineJoin = "round";
    for (const w of this.paths) {
      const age = now - w.from;
      if (age < -60_000 || (w.to && now > w.to)) continue;
      const beat = w.hot ? 0.5 + 0.5 * Math.sin(sec * 4.2) : 0.35;
      g.fillStyle = tint(w.color, 0.08 + 0.14 * beat);
      g.fill(w.path);
      g.strokeStyle = "rgba(3,5,12,0.85)";
      g.lineWidth = 8 * pen;
      g.stroke(w.path);
      g.strokeStyle = tint(w.color, 0.28 + 0.2 * beat);
      g.lineWidth = 13 * pen;
      g.stroke(w.path);
      g.strokeStyle = w.color;
      g.lineWidth = 3.8 * pen;
      g.stroke(w.path);
    }
  }

  /** The corner of the sight where a tag hides the least of the map. */
  private clearest(
    id: string,
    map: HTMLCanvasElement,
    spots: { dx: number; dy: number; x: number; y: number; ok: boolean }[],
    w: number,
    h: number,
  ) {
    const { side, probe, shape: s } = this;
    const known = this.sides.get(id);
    if (known) return known;
    const k = 200 / s.w;
    if (probe.width !== 200) {
      probe.width = 200;
      probe.height = Math.round(s.h * k);
    }
    const g = probe.getContext("2d", { willReadFrequently: true })!;
    g.drawImage(map, 0, 0, probe.width, probe.height);
    let best = Infinity;
    let next = { dx: 1, dy: -1 };
    for (const c of spots) {
      if (!c.ok) continue;
      const bw = Math.max(2, Math.round(w * k));
      const bh = Math.max(2, Math.round(h * k));
      const d = g.getImageData(
        Math.round(c.x * k),
        Math.round(c.y * k),
        bw,
        bh,
      ).data;
      let busy = 0;
      for (let i = 4; i < d.length; i += 4) {
        const l = d[i] + d[i + 1] + d[i + 2];
        // Bright pixels are names and numbers; steps are lines and echoes.
        busy +=
          Math.abs(l - d[i - 4] - d[i - 3] - d[i - 2]) + (l > 640 ? 300 : 0);
      }
      busy /= d.length / 4;
      // It stays on its side from frame to frame unless another is clearly better.
      if (c.dx === side?.dx && c.dy === side.dy) busy *= 0.6;
      if (busy < best) {
        best = busy;
        next = { dx: c.dx, dy: c.dy };
      }
    }
    this.sides.set(id, next);
    return (this.side = next);
  }

  /** The strongest echo (or the highest value): a pulsing sight and its reading. */
  private mark(
    m: Mark,
    map: HTMLCanvasElement,
    id: string,
    alpha: number,
    sec: number,
  ) {
    const { g, shape: s, look } = this;
    const [x, y] = this.at(m.lon, m.lat);
    const safe = {
      x0: 34,
      x1: s.w - 34,
      y0: s.head.plate.y + s.head.plate.h + 26,
      y1: this.box.y - 26,
    };
    if (x < safe.x0 || x > safe.x1 || y < safe.y0 || y > safe.y1) return;
    const r = m.name ? 13 : 20;
    g.save();
    g.globalAlpha = alpha;
    const wave = (sec * 0.8) % 1;
    g.lineWidth = 3;
    g.strokeStyle = `rgba(255,255,255,${0.7 * (1 - wave)})`;
    g.beginPath();
    g.arc(x, y, r + r * 1.5 * ease(wave), 0, TAU);
    g.stroke();
    for (const [lw, col] of [
      [8, "rgba(3,5,12,0.8)"],
      [3.6, "#ffffff"],
    ] as const) {
      g.lineWidth = lw;
      g.strokeStyle = col;
      g.beginPath();
      g.arc(x, y, r, 0, TAU);
      for (let i = 0; i < 4 && !m.name; i++) {
        const a = (i * Math.PI) / 2;
        g.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
        g.lineTo(x + Math.cos(a) * r * 1.55, y + Math.sin(a) * r * 1.55);
      }
      g.stroke();
    }
    const text = m.text.toUpperCase().replace("DBZ", "dBZ");
    const name = m.name ? `${m.name.toUpperCase()}  ` : "";
    const size = m.name ? 27 : 32;
    this.font(g, 600, size, 0.6);
    const nw = name ? g.measureText(name).width : 0;
    this.font(g, 800, size, 0.6);
    const bw = nw + g.measureText(text).width + 34;
    const bh = size + 10;
    const gap = r * 2.1;
    const { dx, dy } = this.clearest(
      id,
      map,
      [
        [1, -1],
        [-1, -1],
        [1, 1],
        [-1, 1],
      ].map(([a, b]) => {
        const c = {
          dx: a,
          dy: b,
          x: a > 0 ? x + gap : x - gap - bw,
          y: b < 0 ? y - gap - bh * 0.6 : y + gap - bh * 0.4,
        };
        const ok =
          c.x > 20 &&
          c.x + bw < s.w - 20 &&
          c.y > safe.y0 &&
          c.y + bh < safe.y1;
        return { ...c, ok };
      }),
      bw,
      bh,
    );
    const bx = dx > 0 ? x + gap : x - gap - bw;
    const by = dy < 0 ? y - gap - bh * 0.6 : y + gap - bh * 0.4;
    g.strokeStyle = "rgba(255,255,255,0.9)";
    g.lineWidth = 2.4;
    g.beginPath();
    g.moveTo(x + dx * r * 0.74, y + dy * r * 0.74);
    g.lineTo(dx > 0 ? bx : bx + bw, by + bh / 2);
    g.stroke();
    const p = this.cut(bx, by, bw, bh, 11);
    g.fillStyle = "rgba(4,6,13,0.88)";
    g.fill(p);
    g.strokeStyle = readable(m.color);
    g.lineWidth = 2;
    g.stroke(p);
    const base = by + bh / 2 + size * 0.36;
    if (name) {
      this.font(g, 600, size, 0.6);
      g.fillStyle = "rgba(255,255,255,0.78)";
      g.fillText(name, bx + 17, base);
    }
    this.font(g, 800, size, 0.6);
    g.fillStyle = name ? readable(m.color) : look.text;
    g.fillText(text, bx + 17 + nw, base);
    g.restore();
  }

  private stat(
    st: Reading["stats"][number] | undefined,
    x: number,
    w: number,
    y: number,
    alpha: number,
    lift: number,
  ) {
    if (!st || alpha <= 0) return;
    const { g, cast } = this;
    g.save();
    g.globalAlpha = alpha * this.lit;
    let size = 21;
    this.font(g, 700, size, 1.8);
    const label = st.k.toUpperCase();
    while (size > 14 && g.measureText(label).width > w)
      this.font(g, 700, --size, 1.2);
    g.fillStyle = "rgba(255,255,255,0.66)";
    g.fillText(label, x, y + 40);
    let big = 68;
    this.font(g, 800, big);
    const v = st.v.toUpperCase().replace("DBZ", "dBZ");
    while (big > 30 && g.measureText(v).width > w) this.font(g, 800, --big);
    const col =
      st.color ??
      (st.at !== undefined && cast.key
        ? keyColor(cast.key.colors, st.at)
        : null);
    g.fillStyle = col ? readable(col) : "#ffffff";
    g.shadowColor = col ? tint("#ffffff", 0) : "transparent";
    g.fillText(v, x, y + 101 + lift);
    if (st.sub) {
      let sub = 21;
      this.font(g, 600, sub, 0.4);
      while (sub > 14 && g.measureText(st.sub).width > w)
        this.font(g, 600, --sub, 0.2);
      g.fillStyle = "rgba(255,255,255,0.82)";
      g.fillText(st.sub, x, y + 131);
    }
    g.restore();
  }

  /** A sentence where the readings would be, for a map with none. */
  private about(x: number, w: number, y: number, h: number) {
    const { g, cast } = this;
    if (!cast.about) return;
    let size = 25;
    let lines: string[] = [];
    const wrap = () => {
      this.font(g, 600, size, 0, true);
      lines = [];
      let line = "";
      for (const word of cast.about!.split(/\s+/)) {
        const t = line ? `${line} ${word}` : word;
        if (g.measureText(t).width > w && line) {
          lines.push(line);
          line = word;
        } else line = t;
      }
      if (line) lines.push(line);
    };
    wrap();
    while (size > 15 && lines.length * size * 1.34 > h) {
      size--;
      wrap();
    }
    const lh = size * 1.34;
    const y0 = y + (h - lines.length * lh) / 2 + size;
    g.fillStyle = "rgba(255,255,255,0.86)";
    lines.forEach((l, i) => g.fillText(l, x, y0 + i * lh));
  }

  private paintHead(e: number, sec: number) {
    const { g, shape: s, cast, look } = this;
    const { plate: p, y: top } = s.head;
    const dx = -60 * (1 - e);
    g.save();
    g.globalAlpha = e;
    this.frost(
      this.cut(p.x + dx, p.y, p.w, p.h, 30, false),
      p.x + dx,
      p.y,
      p.w,
      p.h,
    );
    g.globalAlpha = e;
    g.drawImage(
      this.head!,
      dx,
      top,
      this.head!.width / this.scale,
      this.head!.height / this.scale,
    );
    // The flag over the title.
    const text = cast.flag.toUpperCase();
    const color = cast.live ? LIVE : look.accent;
    this.font(g, 800, 25, 3);
    const fx = p.x + 104 + dx;
    const fy = p.y - 45;
    const fw = g.measureText(text).width + 62;
    const path = new Path2D();
    path.moveTo(fx + 10, fy);
    path.lineTo(fx + fw, fy);
    path.lineTo(fx + fw - 10, fy + 36);
    path.lineTo(fx, fy + 36);
    path.closePath();
    g.fillStyle = "rgba(4,6,13,0.84)";
    g.fill(path);
    g.strokeStyle = color;
    g.lineWidth = 2.2;
    g.stroke(path);
    const beat = 0.5 + 0.5 * Math.sin(sec * 4.4);
    const [cx, cy] = [fx + 29, fy + 18];
    g.fillStyle = tint(color, 0.18 + 0.32 * beat);
    g.beginPath();
    g.arc(cx, cy, 9 + 5 * beat, 0, TAU);
    g.fill();
    g.fillStyle = color;
    g.beginPath();
    g.arc(cx, cy, 6.5, 0, TAU);
    g.fill();
    g.fillStyle = "#ffffff";
    g.fillText(text, fx + 48, fy + 27);
    g.restore();
  }

  private paintDeck(o: Shot, e: number) {
    const { g, shape: s, cast, look, box: d } = this;
    const wide = s.id === "wide";
    this.lit = e;
    const dy = 90 * (1 - e);
    g.save();
    g.translate(0, dy);
    g.globalAlpha = e;
    const plate = this.cut(d.x, d.y, d.w, d.h, 28);
    // The frost is read from the picture itself, so it is taken where the plate really is.
    g.save();
    g.translate(0, -dy);
    this.frost(this.cut(d.x, d.y + dy, d.w, d.h, 28), d.x, d.y + dy, d.w, d.h);
    g.restore();
    g.globalAlpha = e;
    g.drawImage(
      this.deck!,
      0,
      d.y - 20,
      this.deck!.width / this.scale,
      this.deck!.height / this.scale,
    );
    // A light crosses the plate as it lands, then its top edge now and then.
    if (o.intro < 1) {
      g.save();
      g.clip(plate);
      const bx = d.x - 260 + (d.w + 520) * glide(o.intro);
      const band = g.createLinearGradient(bx - 130, d.y, bx + 130, d.y + 70);
      band.addColorStop(0, "rgba(255,255,255,0)");
      band.addColorStop(0.5, "rgba(255,255,255,0.2)");
      band.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = band;
      g.fillRect(d.x, d.y, d.w, d.h);
      g.restore();
    }
    const run = ((o.sec + 1.2) % 4.6) / 2.1;
    if (run < 1) {
      const bx = d.x + 28 + (d.w - 28) * glide(run);
      const spark = g.createLinearGradient(bx - 150, 0, bx + 30, 0);
      spark.addColorStop(0, "rgba(255,255,255,0)");
      spark.addColorStop(0.8, tint(look.accent, 0.95));
      spark.addColorStop(1, "rgba(255,255,255,0)");
      g.strokeStyle = spark;
      g.lineWidth = 4;
      g.beginPath();
      g.moveTo(Math.max(d.x + 28, bx - 150), d.y);
      g.lineTo(Math.min(d.x + d.w, bx + 30), d.y);
      g.stroke();
    }

    g.translate(d.x, d.y);
    // The clock, its tag and its day.
    const rolling = o.mix < 1 && o.was !== o.k;
    const p = rolling ? o.mix : 1;
    const late = p >= 0.5;
    const shown = late ? o.k : o.was;
    const tag = cast.tag(shown);
    const newest = cast.live && tag === "LATEST";
    this.font(g, 800, 23, 2);
    const tw = g.measureText(tag).width + 30;
    const pill = new Path2D();
    pill.moveTo(38, 24);
    pill.lineTo(30 + tw + 8, 24);
    pill.lineTo(30 + tw, 56);
    pill.lineTo(30, 56);
    pill.closePath();
    const lit = newest ? 0.5 + 0.5 * Math.sin(o.sec * 5) : 0;
    g.fillStyle = tint(look.accent, 0.1 + 0.16 * lit);
    g.fill(pill);
    g.strokeStyle = look.accent;
    g.lineWidth = 2;
    g.stroke(pill);
    g.fillStyle = look.accent;
    g.fillText(tag, 47, 48);
    this.font(g, 700, 25, 1);
    g.fillStyle = "rgba(255,255,255,0.86)";
    const date = this.date(shown);
    let ds = 25;
    const room = (wide ? 404 : 424) - (30 + tw + 22);
    while (ds > 15 && g.measureText(date).width > room)
      this.font(g, 700, --ds, 0.4);
    g.fillText(date, 30 + tw + 22, 48);
    g.save();
    g.shadowColor = tint(look.accent, 0.6);
    g.shadowBlur = 22 * this.scale;
    g.fillStyle = "#ffffff";
    this.roll(
      this.clock(rolling ? o.was : o.k),
      this.clock(o.k),
      p,
      28,
      wide ? 158 : 137,
      wide ? 116 : 104,
    );
    g.restore();

    // The readings: the old ones lift away as the new ones settle.
    const [c0, c1] = this.cells;
    const ys = wide ? 26 : 4;
    if (cast.read) {
      const q = rolling ? glide(o.mix * 1.6 - 0.3) : 1;
      [c0, c1].forEach((c, i) => {
        const a = o.readWas.stats[i];
        const b = o.read.stats[i];
        const still = a && b && a.v === b.v && a.k === b.k;
        if (still) this.stat(b, c.x, c.w, ys, 1, 0);
        else {
          if (q < 1) this.stat(a, c.x, c.w, ys, 1 - q, -14 * q);
          this.stat(b, c.x, c.w, ys, q, 14 * (1 - q));
        }
      });
      if (!o.read.stats.length && !o.readWas.stats.length)
        this.about(c0.x, c1.x + c1.w - c0.x, wide ? 26 : 24, wide ? 152 : 118);
    } else
      this.about(c0.x, c1.x + c1.w - c0.x, wide ? 26 : 24, wide ? 152 : 118);

    // The timeline: what has played, and the lit playhead gliding along it.
    const { x, w, y } = this.lane;
    const head = x + w * clamp(o.pos);
    const done = g.createLinearGradient(x, 0, head, 0);
    done.addColorStop(0, tint(look.accent, 0.35));
    done.addColorStop(0.75, look.accent);
    done.addColorStop(1, "#ffffff");
    g.fillStyle = done;
    g.beginPath();
    g.roundRect(x, y - 3.5, Math.max(7, head - x), 7, 3.5);
    g.fill();
    const halo = g.createRadialGradient(head, y, 0, head, y, 34);
    halo.addColorStop(0, tint(look.accent, 0.7));
    halo.addColorStop(1, tint(look.accent, 0));
    g.fillStyle = halo;
    g.fillRect(head - 34, y - 34, 68, 68);
    g.save();
    g.translate(head, y);
    g.rotate(Math.PI / 4);
    g.fillStyle = "#ffffff";
    g.fillRect(-9, -9, 18, 18);
    g.strokeStyle = look.accent;
    g.lineWidth = 3;
    g.strokeRect(-9, -9, 18, 18);
    g.restore();
    this.pins(o, rolling);
    g.restore();
  }

  /** Each reading's place on the key: a small lit pointer over the bar. */
  private pins(o: Shot, rolling: boolean) {
    const { g, cast, bar } = this;
    if (!cast.key || !bar.w) return;
    const q = rolling ? glide(o.mix) : 1;
    o.read.stats.forEach((st, i) => {
      if (st.at === undefined) return;
      const was = o.readWas.stats[i]?.at ?? st.at;
      const at = was + (st.at - was) * q;
      const x = bar.x + bar.w * at;
      const col = readable(st.color ?? keyColor(cast.key!.colors, at));
      g.beginPath();
      g.moveTo(x - 10, bar.y - 15);
      g.lineTo(x + 10, bar.y - 15);
      g.lineTo(x, bar.y + 1);
      g.closePath();
      g.fillStyle = "#ffffff";
      g.fill();
      g.strokeStyle = "rgba(3,5,12,0.9)";
      g.lineWidth = 2;
      g.stroke();
      g.fillStyle = col;
      g.fillRect(x - 1.5, bar.y, 3, bar.h);
      g.fillStyle = "#ffffff";
      g.fillRect(x - 0.8, bar.y, 1.6, bar.h);
    });
  }

  /** Map only (W18): what, where and when in one line, and the key. */
  private paintPlain(o: Shot) {
    const { g, shape: s, cast } = this;
    const k = o.k;
    g.save();
    g.shadowColor = "rgba(0,0,0,0.95)";
    g.shadowBlur = 10 * this.scale;
    const time = `${this.clock(k)}  ${this.date(k)}`;
    this.font(g, 700, 30, 0.6);
    const tw = g.measureText(time).width;
    g.textAlign = "right";
    g.fillStyle = "rgba(255,255,255,0.92)";
    g.fillText(time, s.w - 30, 50);
    g.textAlign = "left";
    let size = 40;
    const room = s.w - 60 - tw - 30;
    const title = cast.title.toUpperCase();
    this.font(g, 800, size);
    while (size > 22 && g.measureText(title).width > room)
      this.font(g, 800, --size);
    g.fillStyle = "#ffffff";
    g.fillText(title, 30, 52);
    this.font(g, 600, 24, 0.8);
    g.fillStyle = "rgba(255,255,255,0.82)";
    const sub = `${cast.live ? "" : `${cast.flag}  ·  `}${cast.sub}`;
    let ss = 24;
    while (
      ss > 14 &&
      g.measureText(`${sub}  ·  ${cast.tag(k)}`).width > s.w - 60
    )
      this.font(g, 600, --ss, 0.4);
    g.fillText(`${sub}  ·  ${cast.tag(k)}`, 30, 84);
    this.font(g, 600, 14, 0.2, true);
    g.fillStyle = "rgba(255,255,255,0.6)";
    g.fillText(this.credit, 30, s.h - 12, s.w - 60);
    g.shadowBlur = 5 * this.scale;
    if (cast.key)
      this.drawKey(
        g,
        cast.key.ticks ? { ...cast.key, words: undefined } : cast.key,
        30,
        s.h - 92,
        s.w - 60,
      );
    g.restore();
  }

  /** One frame of the film (or the picture). */
  paint(o: Shot): HTMLCanvasElement {
    const { g, shape: s } = this;
    const e1 = ease(o.intro * 1.5);
    const e2 = ease(o.intro * 1.5 - 0.35);
    g.globalAlpha = 1;
    g.shadowBlur = 0;
    g.textAlign = "left";
    // The map lands with a slow push that stops when the loop starts.
    const z = 1 + 0.05 * (1 - ease(o.intro));
    g.save();
    g.translate(s.w / 2, s.h / 2);
    g.scale(z, z);
    g.translate(-s.w / 2, -s.h / 2);
    if (o.from && o.mix < 1) {
      g.drawImage(o.from, 0, 0, s.w, s.h);
      g.globalAlpha = glide(o.mix);
    }
    g.drawImage(o.map, 0, 0, s.w, s.h);
    g.globalAlpha = 1;
    if (this.paths.length) this.warnings(this.cast.time(o.k).getTime(), o.sec);
    g.restore();
    g.drawImage(this.shade, 0, 0, s.w, s.h);
    if (this.plain) {
      this.paintPlain(o);
      return this.out;
    }
    const q = o.mix < 1 && o.was !== o.k ? glide(o.mix) : 1;
    if (q < 1)
      for (const m of o.readWas.marks)
        this.mark(m, o.from ?? o.map, `${o.was}`, (1 - q) * e2, o.sec);
    for (const m of o.read.marks) this.mark(m, o.map, `${o.k}`, q * e2, o.sec);
    this.paintHead(e1, o.sec);
    this.paintDeck(o, e2);
    return this.out;
  }
}
