/**
 * The share-card kit (owner, 2026-11-13: share pictures with a wow factor that still read as
 * professional). One look for every page: the theme's ground with a glow and a faint grid,
 * weather.sswx.space top left, SSWX Weather Center over the page's name, lit frames, rings,
 * tiles and panels. Drawn on the phone and loaded only when someone shares, so it costs the
 * server nothing and no page carries it until it's used.
 */
import { lit } from "@/lib/colors/lit";
import { brandLogo, drawLogo } from "./logo";

type Ctx = CanvasRenderingContext2D & { letterSpacing?: string };

export type Tokens = {
  accent: string;
  text: string;
  muted: string;
  line: string;
  bg: string;
  sans: string;
  disp: string;
  /** The StormSync Media logo; null when it could not load. */
  logo?: HTMLImageElement | null;
};

/** The theme's tokens, with the display face loaded; `accent` overrides the glow color. */
export async function tokens(accent?: string): Promise<Tokens> {
  const css = getComputedStyle(document.documentElement);
  const v = (n: string, d: string) => css.getPropertyValue(n).trim() || d;
  const sans = getComputedStyle(document.body).fontFamily;
  const disp = v("--font-display", sans);
  // Each on its own: a font that can't be named here must not cost the picture its logo.
  const [logo] = await Promise.all([
    brandLogo(),
    ...[`800 72px ${disp}`, `700 20px ${sans}`].map((f) =>
      document.fonts.load(f).catch(() => {}),
    ),
  ]);
  return {
    logo,
    accent: accent || v("--accent", "#d9b76f"),
    text: v("--text", "#f2f2f5"),
    muted: v("--muted", "#9a9aa6"),
    line: v("--line", "#2a2a36"),
    bg: v("--bg", "#07080f"),
    sans,
    disp,
  };
}

export const W = 1080;
const PAD = 56;
/** The side margin of the words on a bare picture, whose map runs edge to edge. */
const EDGE = 36;
/** The basemaps' data credit, which every map picture has to carry. */
const CREDIT = "Map © OpenStreetMap contributors, Mapbox";
/** Drawn in 1080-wide units and saved at twice that: 2160 pixels across (Fix list #44 item 5). */
export const S = 2;
// 3800 × 2 tall at 2160 wide stays under phones' 16.7-million-pixel canvas limit.
const MAX_H = 3800;

export type Tile = { k: string; v: string; sub?: string; color?: string };

export class Card {
  readonly g: Ctx;
  readonly t: Tokens;
  readonly pad = PAD;
  /**
   * Only the map or the data (W18): a line saying what and when, the picture edge to edge, its
   * key. Every other block (dial, tiles, panels, words) is skipped unless it is drawn in `data`.
   */
  readonly bare: boolean;
  /** How wide it is laid out; a bare loop may be narrower, to fit a tall map. */
  readonly width: number;
  /** The box text and blocks fill: the page, or a panel's inside. */
  x: number;
  w: number;
  y = 0;
  private c: HTMLCanvasElement;
  private asked = 0;

  constructor(t: Tokens, o: { bare?: boolean; width?: number } = {}) {
    this.t = t;
    this.bare = !!o.bare;
    this.width = o.width ?? W;
    this.x = this.bare ? EDGE : PAD;
    this.w = this.width - this.x * 2;
    this.c = document.createElement("canvas");
    this.c.width = this.width * S;
    this.c.height = MAX_H * S;
    this.g = this.c.getContext("2d")! as Ctx;
    this.g.scale(S, S);
    this.g.textBaseline = "alphabetic";
  }

  /** Drawn on a bare picture too: the data itself. */
  data(draw: () => void) {
    this.asked++;
    try {
      draw();
    } finally {
      this.asked--;
    }
  }
  private get skip() {
    return this.bare && !this.asked;
  }

  font(weight: number, size: number, disp = false) {
    this.g.font = `${weight} ${size}px ${disp ? this.t.disp : this.t.sans}`;
  }
  track(px: number) {
    this.g.letterSpacing = `${px}px`;
  }
  glow(blur: number, color = this.t.accent) {
    this.g.shadowColor = color;
    this.g.shadowBlur = blur;
  }
  reset() {
    this.g.shadowBlur = 0;
    this.g.globalAlpha = 1;
    this.g.textAlign = "left";
    this.track(0);
  }
  rr(x: number, y: number, w: number, h: number, r: number) {
    this.g.beginPath();
    this.g.roundRect(x, y, w, h, r);
  }
  gap(n: number) {
    if (!this.skip) this.y += n;
  }
  /** Room left before the card's height cap; blocks stop drawing when it runs out. */
  get room() {
    return MAX_H - 220 - this.y;
  }

  wrap(text: string, w: number) {
    const out: string[] = [];
    let line = "";
    for (const word of text.split(/\s+/).filter(Boolean)) {
      const t = line ? `${line} ${word}` : word;
      if (this.g.measureText(t).width > w && line) {
        out.push(line);
        line = word;
      } else line = t;
    }
    if (line) out.push(line);
    return out;
  }

  /** A wrapped paragraph in the current box. */
  text(
    str: string,
    o: {
      size?: number;
      weight?: number;
      color?: string;
      disp?: boolean;
      lh?: number;
      max?: number;
      align?: CanvasTextAlign;
      alpha?: number;
      track?: number;
    } = {},
  ) {
    if (this.skip) return 0;
    const size = o.size ?? 22;
    const lh = size * (o.lh ?? 1.5);
    this.font(o.weight ?? 400, size, o.disp);
    if (o.track) this.track(o.track);
    let lines = this.wrap(str, this.w);
    const max = o.max ?? 99;
    if (lines.length > max) {
      lines = lines.slice(0, max);
      lines[max - 1] = `${lines[max - 1].replace(/[\s,.;:]+$/, "")}…`;
    }
    const g = this.g;
    g.fillStyle = o.color ?? this.t.text;
    g.globalAlpha = o.alpha ?? 1;
    g.textAlign = o.align ?? "left";
    const x =
      o.align === "center"
        ? this.x + this.w / 2
        : o.align === "right"
          ? this.x + this.w
          : this.x;
    lines.forEach((l, i) => g.fillText(l, x, this.y + size * 0.95 + i * lh));
    this.y += size * 0.95 + (lines.length - 1) * lh + size * 0.45;
    this.reset();
    return lines.length;
  }

  /** Small tracked capitals, the kit's section label. */
  label(str: string, color = this.t.accent, align: CanvasTextAlign = "left") {
    this.text(str.toUpperCase(), {
      size: 15,
      weight: 800,
      color,
      track: 5,
      align,
    });
    this.gap(10);
  }

  /** The link top left, the logo as the crest, the time top right, then the page's name. */
  header(title: string, sub?: string, right?: string) {
    const g = this.g;
    if (this.bare) {
      this.y = bareLine(g, this.t, this.width, title, sub, right);
      return;
    }
    this.y = 58;
    this.font(700, 17);
    this.track(3);
    g.fillStyle = this.t.accent;
    g.fillText("WEATHER.SSWX.SPACE", PAD, this.y);
    g.textAlign = "right";
    g.fillStyle = this.t.muted;
    g.fillText(
      new Date()
        .toLocaleString("en-US", {
          month: "short",
          day: "numeric",
          hour: "numeric",
          minute: "2-digit",
        })
        .toUpperCase(),
      W - PAD,
      this.y,
    );
    this.reset();
    this.y += drawLogo(g, this.t.logo, W / 2, 20, 138, "center") ? 136 : 74;
    g.textAlign = "center";
    this.font(800, 19);
    this.track(9);
    g.fillStyle = this.t.accent;
    g.fillText("SSWX WEATHER CENTER", W / 2, this.y);
    this.reset();
    this.y += 86;
    let size = 76;
    this.font(800, size, true);
    while (size > 30 && g.measureText(title).width > this.w) {
      size -= 4;
      this.font(800, size, true);
    }
    g.textAlign = "center";
    this.glow(30);
    g.fillStyle = this.t.text;
    g.fillText(title, W / 2, this.y);
    this.reset();
    if (sub) {
      this.y += 30;
      this.text(sub, {
        size: 25,
        weight: 500,
        color: this.t.muted,
        align: "center",
        max: 2,
        lh: 1.3,
      });
    }
    this.gap(34);
  }

  /** A segmented ring gauge (the score dials' look), lit to `frac`, centred at (cx, cy). */
  ring(
    cx: number,
    cy: number,
    r: number,
    frac: number,
    color: string,
    big: string,
    small: string,
  ) {
    const g = this.g;
    const segs = 60;
    const lit = Math.round(Math.max(0, Math.min(1, frac)) * segs);
    g.lineCap = "round";
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2 - Math.PI / 2;
      const long = i % 5 === 0;
      const r0 = r - (long ? 26 : 18);
      g.beginPath();
      g.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
      g.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
      g.lineWidth = long ? 6 : 5;
      if (i < lit) {
        g.strokeStyle = color;
        this.glow(14, color);
      } else {
        g.strokeStyle = this.t.line;
        g.shadowBlur = 0;
      }
      g.stroke();
    }
    this.reset();
    // Inner disc and the reading.
    const grad = g.createRadialGradient(cx, cy, 0, cx, cy, r - 30);
    grad.addColorStop(0, "rgba(255,255,255,0.06)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grad;
    g.beginPath();
    g.arc(cx, cy, r - 30, 0, Math.PI * 2);
    g.fill();
    g.textAlign = "center";
    this.font(800, Math.round(r * 0.62), true);
    this.glow(24, color);
    g.fillStyle = this.t.text;
    g.fillText(big, cx, cy + r * 0.2);
    this.reset();
    g.textAlign = "center";
    this.font(700, 16);
    this.track(3);
    g.fillStyle = this.t.muted;
    g.fillText(small.toUpperCase(), cx, cy + r * 0.2 + 34);
    this.reset();
  }

  /**
   * A ring on the left with a kicker, a big colored name and a paragraph beside it: the hero
   * every card opens with.
   */
  hero(o: {
    frac: number;
    color: string;
    big: string;
    small: string;
    kicker: string;
    name: string;
    body?: string;
  }) {
    if (this.skip) return;
    const r = 150;
    const top = this.y;
    // The data's own color lights the whole opening, and is lifted until it reads on black
    // (W5: a deep purple "Good" was nearly invisible).
    const tone = lit(o.color);
    const wash = this.g.createRadialGradient(
      this.x + r,
      top + r,
      0,
      this.x + r,
      top + r,
      620,
    );
    wash.addColorStop(0, tone);
    wash.addColorStop(1, "transparent");
    this.g.globalAlpha = 0.13;
    this.g.fillStyle = wash;
    this.g.fillRect(0, Math.max(0, top - 330), this.width, 960);
    this.g.globalAlpha = 1;
    this.ring(this.x + r + 6, top + r + 6, r, o.frac, tone, o.big, o.small);
    const x0 = this.x;
    const w0 = this.w;
    this.x = x0 + r * 2 + 50;
    this.w = w0 - (r * 2 + 50);
    // The words sit centered against the dial.
    this.font(800, 52, true);
    const names = Math.min(2, this.wrap(o.name, this.w).length);
    this.font(400, 22);
    const lines = o.body ? Math.min(6, this.wrap(o.body, this.w).length) : 0;
    this.y =
      top + Math.max(6, (r * 2 + 12 - (34 + names * 60 + 24 + lines * 33)) / 2);
    this.label(o.kicker, this.t.muted);
    this.glow(22, tone);
    this.text(o.name, {
      size: 52,
      weight: 800,
      disp: true,
      color: tone,
      lh: 1.1,
      max: 2,
    });
    this.gap(8);
    if (o.body)
      this.text(o.body, { size: 22, color: this.t.text, alpha: 0.86, max: 6 });
    this.x = x0;
    this.w = w0;
    this.y = Math.max(this.y, top + r * 2 + 12) + 30;
  }

  /** Stat tiles in a grid; the value shrinks to fit its tile. */
  tiles(items: Tile[], cols = 3) {
    if (this.skip) return;
    const g = this.g;
    const gapX = 16;
    // A short last row stretches to the full width, so no empty hole is left (W5).
    const rowsN = Math.ceil(items.length / cols);
    const lastN = items.length - (rowsN - 1) * cols;
    const th = items.some((t) => t.sub) ? 142 : 116;
    items.forEach((t, i) => {
      const row = Math.floor(i / cols);
      const n = row === rowsN - 1 ? lastN : cols;
      const tw = (this.w - gapX * (n - 1)) / n;
      const x = this.x + (i % cols) * (tw + gapX);
      const y = this.y + row * (th + gapX);
      const tone = t.color && lit(t.color);
      const face = g.createLinearGradient(x, y, x, y + th);
      face.addColorStop(0, "rgba(255,255,255,0.06)");
      face.addColorStop(1, "rgba(255,255,255,0.02)");
      g.fillStyle = face;
      this.rr(x, y, tw, th, 18);
      g.fill();
      g.strokeStyle = this.t.line;
      g.lineWidth = 1.5;
      this.rr(x + 0.75, y + 0.75, tw - 1.5, th - 1.5, 18);
      g.stroke();
      if (tone) {
        g.fillStyle = tone;
        this.glow(12, tone);
        this.rr(x + 20, y + 18, 30, 4, 2);
        g.fill();
        this.reset();
      }
      this.font(700, 14);
      this.track(3);
      g.fillStyle = this.t.muted;
      g.fillText(t.k.toUpperCase(), x + 20, y + 46, tw - 40);
      this.reset();
      let size = 38;
      this.font(800, size, true);
      while (size > 20 && g.measureText(t.v).width > tw - 40) {
        size -= 2;
        this.font(800, size, true);
      }
      g.fillStyle = tone ?? this.t.text;
      if (tone) this.glow(16, tone);
      g.fillText(t.v, x + 20, y + 90);
      this.reset();
      if (t.sub) {
        this.font(500, 17);
        g.fillStyle = this.t.muted;
        g.fillText(t.sub, x + 20, y + 120, tw - 40);
      }
    });
    this.y += Math.ceil(items.length / cols) * (th + gapX) - gapX + 30;
  }

  /** A glowing bar, `frac` full, with optional tick marks (fractions). */
  meter(frac: number, color: string, ticks: number[] = [], h = 14) {
    if (this.skip) return;
    const g = this.g;
    g.fillStyle = "rgba(255,255,255,0.06)";
    this.rr(this.x, this.y, this.w, h, h / 2);
    g.fill();
    const f = Math.max(0, Math.min(1, frac));
    if (f > 0) {
      const grad = g.createLinearGradient(this.x, 0, this.x + this.w * f, 0);
      grad.addColorStop(0, "rgba(255,255,255,0.15)");
      grad.addColorStop(0.35, color);
      grad.addColorStop(1, color);
      g.fillStyle = grad;
      this.glow(16, color);
      this.rr(this.x, this.y, Math.max(h, this.w * f), h, h / 2);
      g.fill();
      this.reset();
    }
    g.fillStyle = this.t.bg;
    for (const t of ticks) g.fillRect(this.x + this.w * t - 1.5, this.y, 3, h);
    this.y += h;
  }

  /**
   * The map, or any picture, in a lit frame with corner marks. A tall picture may lose up to
   * `crop` of its height (top and bottom equally) to fill more of the width.
   */
  frame(
    img: CanvasImageSource & { width: number; height: number },
    maxH = 1100,
    crop = 0,
    /** Bare pictures: false when it isn't a map, so it carries no map credit. */
    credit = true,
  ) {
    const g = this.g;
    if (this.bare) {
      const h = Math.round((img.height * this.width) / img.width);
      const y = this.y + 6;
      g.imageSmoothingQuality = "high";
      g.drawImage(img, 0, y, this.width, h);
      if (credit) {
        mapCredit(g, this.t, this.width - 12, y + h - 10);
        this.reset();
      }
      this.y = y + h + 24;
      return { x: 0, y, w: this.width, h };
    }
    const k = Math.min(this.w / img.width, maxH / (img.height * (1 - crop)));
    const mw = Math.round(img.width * k);
    const mh = Math.round(Math.min(img.height * k, maxH));
    const sh = mh / k;
    const mx = this.x + (this.w - mw) / 2;
    const y = this.y + 12;
    g.save();
    this.glow(46);
    g.fillStyle = "#000";
    this.rr(mx, y, mw, mh, 22);
    g.fill();
    g.restore();
    g.save();
    this.rr(mx, y, mw, mh, 22);
    g.clip();
    g.drawImage(img, 0, (img.height - sh) / 2, img.width, sh, mx, y, mw, mh);
    g.restore();
    g.strokeStyle = this.t.accent;
    g.globalAlpha = 0.55;
    g.lineWidth = 1.5;
    this.rr(mx + 0.75, y + 0.75, mw - 1.5, mh - 1.5, 22);
    g.stroke();
    g.globalAlpha = 1;
    g.lineWidth = 3;
    this.glow(12);
    const o = 12;
    const L = 34;
    for (const [cx, cy, dx, dy] of [
      [mx - o, y - o, 1, 1],
      [mx + mw + o, y - o, -1, 1],
      [mx - o, y + mh + o, 1, -1],
      [mx + mw + o, y + mh + o, -1, -1],
    ]) {
      g.beginPath();
      g.moveTo(cx, cy + dy * L);
      g.lineTo(cx, cy);
      g.lineTo(cx + dx * L, cy);
      g.stroke();
    }
    this.reset();
    this.y = y + mh + 42;
    return { x: mx, y, w: mw, h: mh };
  }

  /** A color scale: the gradient bar, its ticks under it, and its name. */
  scale(colors: string[], ticks: (string | number)[], name: string) {
    const g = this.g;
    this.data(() => this.label(name, this.t.muted, "center"));
    const grad = g.createLinearGradient(this.x, 0, this.x + this.w, 0);
    colors.forEach((col, i) =>
      grad.addColorStop(i / Math.max(1, colors.length - 1), col),
    );
    g.fillStyle = grad;
    this.rr(this.x, this.y, this.w, 16, 8);
    g.fill();
    this.y += this.bare ? 46 : 40;
    this.font(600, this.bare ? 23 : 16);
    g.fillStyle = this.bare ? this.t.text : this.t.muted;
    // The ends always, and between them each number that has room of its own.
    const last = ticks.length - 1;
    const wide = (i: number) => g.measureText(String(ticks[i])).width;
    const at = (i: number) => this.x + (this.w * i) / Math.max(1, last);
    let free = -Infinity;
    ticks.forEach((t, i) => {
      const w = wide(i);
      const from = i === 0 ? at(i) : i === last ? at(i) - w : at(i) - w / 2;
      if (
        i > 0 &&
        i < last &&
        (from < free || from + w + 14 > at(last) - wide(last))
      )
        return;
      g.textAlign = "left";
      g.fillText(String(t), from, this.y);
      free = from + w + 14;
    });
    this.reset();
    this.y += 24;
  }

  /** A map's key, whichever kind it has. */
  key(k?: MapKey | null) {
    if (k?.scale) this.scale(k.scale.colors, k.scale.ticks, k.scale.name);
    if (k?.items?.length) this.legend(k.items);
  }

  /** Wipe the drawing to draw the next frame of an animation. */
  restart() {
    this.g.clearRect(0, 0, this.width, MAX_H);
    this.reset();
    this.x = this.bare ? EDGE : PAD;
    this.w = this.width - this.x * 2;
    this.y = 0;
  }

  /** Color keys, wrapping, centred line by line. */
  legend(items: [string, string][]) {
    const g = this.g;
    // Under a map on its own the key is read on a phone: larger there.
    const z = this.bare ? 1.35 : 1;
    this.font(600, 19 * z);
    const it = items.map(([l, col]) => ({
      l,
      col,
      w: 26 * z + g.measureText(l).width,
    }));
    const rows: (typeof it)[] = [[]];
    let rw = 0;
    for (const x of it) {
      if (rw + x.w > this.w && rows[rows.length - 1].length) {
        rows.push([]);
        rw = 0;
      }
      rows[rows.length - 1].push(x);
      rw += x.w + 26 * z;
    }
    for (const row of rows.filter((r) => r.length)) {
      let x =
        this.x + (this.w - row.reduce((a, b) => a + b.w + 26 * z, -26 * z)) / 2;
      for (const b of row) {
        g.fillStyle = b.col;
        this.rr(x, this.y + 3, 16 * z, 16 * z, 4);
        g.fill();
        // A bright rim, so the darkest colors still show on the dark card.
        g.strokeStyle = lit(b.col);
        g.lineWidth = 1.5;
        g.stroke();
        g.fillStyle = this.t.text;
        g.fillText(b.l, x + 26 * z, this.y + 3 + 15 * z);
        x += b.w + 26 * z;
      }
      this.y += 34 * z;
    }
    this.y += 14;
  }

  /** A numbered risk scale: bars climbing left to right, the day's level tall, lit and named. */
  levels(
    items: { label: string; color: string; outline?: boolean }[],
    active: string | null,
  ) {
    const g = this.g;
    const n = items.length;
    const gap = 10;
    const w = (this.w - gap * (n - 1)) / n;
    let deep = 0;
    items.forEach((l, i) => {
      const on = l.label === active;
      const x = this.x + i * (w + gap);
      const h = on ? 58 : 16 + (i / Math.max(1, n - 1)) * 20;
      const tone = lit(l.color);
      g.globalAlpha = on || !active ? 1 : 0.62;
      g.fillStyle = l.color;
      if (on) this.glow(34, tone);
      this.rr(x, this.y + 58 - h, w, h, 9);
      g.fill();
      g.shadowBlur = 0;
      g.strokeStyle = tone;
      g.lineWidth = on ? 3 : 1.5;
      if (l.outline) g.setLineDash([9, 7]);
      g.stroke();
      g.setLineDash([]);
      g.textAlign = "center";
      this.font(on ? 800 : 600, on ? 19 : 16);
      g.fillStyle = on ? tone : this.t.text;
      const words = l.label
        .split(" · ")
        .flatMap((x) => this.wrap(x, w + 4))
        .slice(0, 3);
      words.forEach((x2, k) =>
        g.fillText(x2, x + w / 2, this.y + 86 + k * 22, w + 8),
      );
      deep = Math.max(deep, words.length);
      g.globalAlpha = 1;
    });
    this.reset();
    this.y += 86 + deep * 22 + 18;
  }

  /** Pills with a label and a bold value, wrapping. */
  chips(items: [string, string][], color = this.t.accent) {
    if (this.skip) return;
    const g = this.g;
    let x = this.x;
    const h = 40;
    for (const [k, v] of items) {
      this.font(500, 18);
      const kw = g.measureText(`${k} `).width;
      this.font(800, 18);
      const vw = g.measureText(v).width;
      const w = kw + vw + 32;
      if (x + w > this.x + this.w && x > this.x) {
        x = this.x;
        this.y += h + 10;
      }
      g.strokeStyle = this.t.line;
      g.lineWidth = 1.5;
      g.fillStyle = "rgba(255,255,255,0.03)";
      this.rr(x, this.y, w, h, h / 2);
      g.fill();
      g.stroke();
      this.font(500, 18);
      g.fillStyle = this.t.muted;
      g.fillText(`${k} `, x + 16, this.y + 26);
      this.font(800, 18);
      g.fillStyle = color;
      g.fillText(v, x + 16 + kw, this.y + 26);
      x += w + 10;
    }
    this.y += h + 22;
  }

  /** Bulleted lines with a lit marker. */
  bullets(items: string[], color = this.t.accent, max = 8) {
    if (this.skip) return;
    const x0 = this.x;
    const w0 = this.w;
    for (const it of items.slice(0, max)) {
      if (this.room < 80) break;
      this.g.fillStyle = color;
      this.glow(10, color);
      this.rr(x0, this.y + 12, 8, 8, 2);
      this.g.fill();
      this.reset();
      this.x = x0 + 26;
      this.w = w0 - 26;
      this.text(it, { size: 21, alpha: 0.9, lh: 1.45, max: 4 });
      this.gap(8);
    }
    this.x = x0;
    this.w = w0;
  }

  divider() {
    if (this.skip) return;
    this.g.fillStyle = this.t.line;
    this.g.fillRect(this.x, this.y, this.w, 1.5);
    this.y += 30;
  }

  /**
   * A framed panel: a label (and a lit tag) on top, `body` drawn inside it. `data`: what's in it
   * is the thing being shared, so a bare picture draws it too, without the frame.
   */
  panel(label: string, tag: string | null, body: () => void, data = false) {
    const g = this.g;
    if (this.bare) {
      if (data) this.data(body);
      else if (this.asked) body();
      else return;
      this.y += 22;
      return;
    }
    const top = this.y;
    const x0 = this.x;
    const w0 = this.w;
    this.x = x0 + 34;
    this.w = w0 - 68;
    this.y = top + 34;
    let under = 0;
    if (tag) {
      this.font(800, 15);
      this.track(4);
      const tw = g.measureText(tag).width + 40;
      const tx = this.x + this.w - tw;
      g.save();
      this.glow(18);
      g.strokeStyle = this.t.accent;
      g.lineWidth = 1.5;
      this.rr(tx, this.y - 6, tw, 36, 18);
      g.stroke();
      g.restore();
      g.fillStyle = this.t.accent;
      g.fillText(tag, tx + 22, this.y + 18);
      this.reset();
      under = this.y + 44;
    }
    this.label(label);
    this.y = Math.max(this.y + 6, under);
    body();
    this.y += 14;
    const h = this.y - top;
    this.x = x0;
    this.w = w0;
    g.save();
    g.globalCompositeOperation = "destination-over";
    g.fillStyle = "rgba(255,255,255,0.028)";
    this.rr(x0, top, w0, h, 24);
    g.fill();
    g.restore();
    g.strokeStyle = this.t.line;
    g.lineWidth = 1.5;
    this.rr(x0 + 0.75, top + 0.75, w0 - 1.5, h - 1.5, 24);
    g.stroke();
    this.y += 30;
  }

  /** The closing line, then the picture, cropped to what was drawn. */
  async finish(foot: string): Promise<Blob> {
    if (!this.bare) {
      this.gap(14);
      this.x = PAD;
      this.w = W - PAD * 2;
      this.text(foot, {
        size: 17,
        weight: 500,
        color: this.t.muted,
        align: "center",
        max: 3,
      });
    }
    const out = this.paint(
      Math.min(MAX_H, Math.ceil(this.y + (this.bare ? 14 : 36))),
    );
    return new Promise<Blob>((ok, no) =>
      out.toBlob((b) => (b ? ok(b) : no(new Error("empty"))), "image/png"),
    );
  }

  /** The drawing so far, `H` tall, on the glowing, gridded ground. */
  paint(H: number, out = document.createElement("canvas")) {
    const W = this.width;
    out.width = W * S;
    out.height = H * S;
    const q = out.getContext("2d")!;
    q.scale(S, S);
    q.fillStyle = this.t.bg;
    q.fillRect(0, 0, W, H);
    if (this.bare) {
      q.drawImage(this.c, 0, 0, W * S, H * S, 0, 0, W, H);
      return out;
    }
    const glow = (x: number, y: number, r: number, a: number) => {
      const rg = q.createRadialGradient(x, y, 0, x, y, r);
      rg.addColorStop(0, this.t.accent);
      rg.addColorStop(1, "transparent");
      q.globalAlpha = a;
      q.fillStyle = rg;
      q.fillRect(x - r, y - r, r * 2, r * 2);
    };
    glow(W / 2, 0, 780, 0.22);
    glow(W, H, 700, 0.1);
    q.globalAlpha = 0.035;
    q.fillStyle = this.t.text;
    for (let gx = 0; gx < W; gx += 40) q.fillRect(gx, 0, 1, H);
    for (let gy = 0; gy < H; gy += 40) q.fillRect(0, gy, W, 1);
    q.globalAlpha = 1;
    q.drawImage(this.c, 0, 0, W * S, H * S, 0, 0, W, H);
    return out;
  }
}

/**
 * A bare picture's one line (W18): what it shows, when, and (loops) the frame's time at the
 * right. Returns the height it takes.
 */
export function bareLine(
  ctx: CanvasRenderingContext2D,
  t: Tokens,
  w: number,
  title: string,
  sub?: string,
  right?: string,
) {
  const g = ctx as Card["g"];
  g.globalAlpha = 1;
  g.shadowBlur = 0;
  g.letterSpacing = "0px";
  let room = w - EDGE * 2;
  if (right) {
    g.textAlign = "right";
    g.font = `800 30px ${t.sans}`;
    g.fillStyle = t.text;
    g.fillText(right, w - EDGE, 52, room * 0.56);
    room -= Math.min(room * 0.56, g.measureText(right).width) + 24;
  }
  g.textAlign = "left";
  let size = 32;
  do g.font = `800 ${size}px ${t.sans}`;
  while (g.measureText(title).width > room && --size > 21);
  g.fillStyle = t.text;
  g.fillText(title, EDGE, 52, room);
  if (!sub) return 74;
  g.font = `500 21px ${t.sans}`;
  g.fillStyle = t.muted;
  g.fillText(sub, EDGE, 84, w - EDGE * 2);
  return 104;
}

/** The basemap's data credit, small, ending at (right, y). */
export function mapCredit(
  g: CanvasRenderingContext2D,
  t: Tokens,
  right: number,
  y: number,
) {
  g.font = `600 13px ${t.sans}`;
  g.textAlign = "right";
  g.lineJoin = "round";
  g.lineWidth = 3;
  g.strokeStyle = "rgba(4,6,12,0.75)";
  g.strokeText(CREDIT, right, y);
  g.fillStyle = "rgba(255,255,255,0.78)";
  g.fillText(CREDIT, right, y);
  g.textAlign = "left";
}

/** What a bare picture says it is: the map or the data, then when it's for. */
export type Bare = [title: string, sub?: string];

/** What a map's colors mean: swatches, a color bar with its ticks, or both. */
export type MapKey = {
  items?: [label: string, color: string][];
  scale?: { colors: string[]; ticks: (string | number)[]; name: string };
};

/** Now, the way a picture of live data is dated. */
export const stamp = (at = new Date()) =>
  at.toLocaleString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  });

/**
 * A card on the theme (or `accent`) with the header drawn; with `bare`, only the map or the data
 * and that line over it.
 */
export async function card(
  title: string,
  sub: string,
  accent?: string,
  bare?: Bare | false,
) {
  const c = new Card(await tokens(accent), { bare: !!bare });
  if (bare) c.header(...bare);
  else c.header(title, sub);
  return c;
}
