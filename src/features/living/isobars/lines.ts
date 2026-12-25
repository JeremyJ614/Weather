import type { Center, Pressure } from "@/lib/systems/core";
import { css, mix, smooth, type Paints, type RGB } from "../scales";
import { smoothPressure, trace } from "./field";

/** Draws the isobars into a header, and a small low wherever a finger presses. */
export type Press = { x: number; y: number; k: number };
/** A line of words over the picture, as shares of it: left, top, right, bottom. */
export type Words = [number, number, number, number];
const COLS = 92;
const ACROSS = 34;

export class Lines {
  private base = new Float32Array(0);
  private f = new Float32Array(0);
  private rows = 0;
  private w = 0;
  private h = 0;
  private lat: number;
  private lon: number;
  private at: (lat: number, lon: number) => number;
  words: Words[] = [];
  constructor(
    private c: HTMLCanvasElement,
    p: Pressure,
    private centers: Center[],
    here: { lat: number; lon: number } | null,
    private paints: Paints,
    private accent: RGB,
    private font: string,
  ) {
    this.at = smoothPressure(p);
    // The place sits right of the words, with the weather coming from the left.
    this.lat = Math.min(50, Math.max(28, here?.lat ?? 39));
    this.lon = Math.min(-74, Math.max(-124, here?.lon ?? -96)) - 6;
  }
  fit() {
    const k = Math.min(2, devicePixelRatio || 1);
    const [w, h] = [
      Math.round(this.c.clientWidth * k),
      Math.round(this.c.clientHeight * k),
    ];
    if (!w || !h) return false;
    if (w === this.w && h === this.h) return true;
    [this.w, this.h] = [w, h];
    [this.c.width, this.c.height] = [w, h];
    this.rows = Math.max(12, Math.round((COLS - 1) * (h / w)) + 1);
    this.base = new Float32Array(COLS * this.rows);
    this.f = new Float32Array(this.base.length);
    for (let j = 0; j < this.rows; j++)
      for (let i = 0; i < COLS; i++) {
        const [lat, lon] = this.place(i / (COLS - 1), j / (this.rows - 1));
        this.base[j * COLS + i] = this.at(lat, lon);
      }
    return true;
  }
  private get tall() {
    return ((ACROSS * this.h) / this.w) * Math.cos((this.lat * Math.PI) / 180);
  }
  private place(x: number, y: number): [number, number] {
    return [this.lat + (0.5 - y) * this.tall, this.lon + (x - 0.5) * ACROSS];
  }
  private spot(lat: number, lon: number): [number, number] {
    return [
      ((lon - this.lon) / ACROSS + 0.5) * this.w,
      (0.5 - (lat - this.lat) / this.tall) * this.h,
    ];
  }

  private clear(x: number, y: number, r: number) {
    const [w, h] = [this.w, this.h];
    return this.words.every(
      ([l, t, b, d]) =>
        x < l * w - r || x > b * w + r || y < t * h - r || y > d * h + r,
    );
  }
  /** `slip` slides every line along by some millibars: how they come in when the page opens. */
  draw(press: Press, slip = 0) {
    const { w, h, base, f, rows, paints } = this;
    const g = this.c.getContext("2d")!;
    g.clearRect(0, 0, w, h);
    const [px, py] = [press.x * (COLS - 1), press.y * (rows - 1)];
    let [lo, hi] = [Infinity, -Infinity];
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < COLS; i++) {
        const o = j * COLS + i;
        const r2 = ((i - px) ** 2 + (j - py) ** 2) / 190;
        const v = base[o] + slip - (press.k * 19) / Math.pow(1 + r2, 1.35);
        f[o] = v;
        if (v < lo) lo = v;
        if (v > hi) hi = v;
      }
    if (Math.abs(press.k) > 0.02) {
      const [x, y, r] = [press.x * w, press.y * h, w * 0.26];
      const glow = g.createRadialGradient(x, y, 0, x, y, r);
      const c = paints.part.low;
      glow.addColorStop(0, css(c, 0.34 * Math.min(1, Math.abs(press.k))));
      glow.addColorStop(1, css(c, 0));
      g.fillStyle = glow;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    const [sx, sy] = [w / (COLS - 1), h / (rows - 1)];
    const tags: [number, number, number][] = [];
    g.lineCap = "round";
    for (let mb = Math.ceil(lo / 2) * 2; mb <= hi; mb += 2) {
      const main = mb % 4 === 0;
      const warm = smooth(1014, 996, mb);
      const cool = smooth(1016, 1034, mb);
      const c = mix(
        mix(this.accent, paints.part.low, warm),
        paints.part.high,
        cool,
      );
      g.strokeStyle = css(c, main ? 0.66 : 0.3);
      g.lineWidth = w * (main ? 0.0038 : 0.0025);
      g.beginPath();
      trace(f, COLS, rows, mb, (x1, y1, x2, y2) => {
        g.moveTo(x1 * sx, y1 * sy);
        g.lineTo(x2 * sx, y2 * sy);
        const [x, y] = [x1 * sx, y1 * sy];
        if (
          main &&
          Math.abs(press.k) < 0.02 &&
          x > w * 0.62 &&
          x < w * 0.94 &&
          y > h * 0.1 &&
          y < h * 0.82 &&
          this.clear(x, y, w * 0.035) &&
          tags.every(([a, b, m]) =>
            m === mb
              ? Math.hypot(a - x, b - y) > w * 0.5
              : Math.hypot(a - x, b - y) > w * 0.1,
          )
        )
          tags.push([x, y, mb]);
      });
      g.stroke();
    }
    // Quieter behind the words, so they read easily.
    g.globalCompositeOperation = "destination-out";
    g.fillStyle = "rgb(0 0 0 / 0.24)";
    for (const [l, t, r, b] of this.words)
      for (const k of [0.022, 0.014, 0.006]) {
        const q = k * w;
        g.beginPath();
        g.roundRect(
          l * w - q,
          t * h - q * 0.5,
          (r - l) * w + q * 2,
          (b - t) * h + q,
          q,
        );
        g.fill();
      }
    g.globalCompositeOperation = "source-over";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.font = `700 ${w * 0.0245}px ${this.font}`;
    for (const [x, y, mb] of tags) {
      g.globalCompositeOperation = "destination-out";
      g.fillStyle = "#000";
      g.beginPath();
      g.ellipse(x, y, w * 0.042, w * 0.02, 0, 0, 7);
      g.fill();
      g.globalCompositeOperation = "source-over";
      g.fillStyle = "rgb(232 238 250 / 0.62)";
      g.fillText(String(mb), x, y);
    }
    for (const c of this.centers) {
      const [x, y] = this.spot(c.lat, c.lon);
      if (x < w * 0.04 || x > w * 0.96 || y < h * 0.1 || y > h * 0.84) continue;
      if (!this.clear(x, y + w * 0.012, w * 0.05)) continue;
      this.mark(g, c.kind, c.mb, x, y, 0.62);
    }
    if (press.k > 0.25)
      this.mark(
        g,
        "L",
        Math.round(f[Math.round(py) * COLS + Math.round(px)]),
        press.x * w,
        press.y * h - w * 0.12,
        Math.min(1, press.k),
      );
  }
  private mark(
    g: CanvasRenderingContext2D,
    kind: "H" | "L",
    mb: number,
    x: number,
    y: number,
    a: number,
  ) {
    const c = this.paints.part[kind === "H" ? "high" : "low"];
    g.font = `800 ${this.w * 0.062}px ${this.font}`;
    g.fillStyle = `rgb(4 7 14 / ${a * 0.7})`;
    g.fillText(kind, x + 1.5, y + 2);
    g.fillStyle = css(c, a);
    g.fillText(kind, x, y);
    g.font = `700 ${this.w * 0.026}px ${this.font}`;
    g.fillText(String(mb), x, y + this.w * 0.044);
  }
}
