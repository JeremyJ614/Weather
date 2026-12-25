import { kindFor } from "@/features/weather/kinds";
import type { Hour } from "@/lib/weather/types";
import { temp, type Units } from "@/lib/units";
import { css, fallOf, mix, smooth, type Paints, type RGB } from "../scales";

/**
 * The Storm Dial's turning part: a whole day around the ring, always from three hours behind the
 * needle to twenty-one ahead, so each full turn is one more day. Rain chance rides on the outside,
 * temperature on the band, daylight on the thin ring inside it.
 */
type Cell = {
  temp: number;
  pop: number;
  color: RGB;
  storm: boolean;
  day: boolean;
  clock: number;
  label: string;
  name: string;
};
export type Look = { text: string; accent: string; dim: string; font: string };

const BACK = 3;
const AHEAD = 21;
const TURN = Math.PI * 2;
const at = (d: number) => (d / 24) * TURN - Math.PI / 2;
const lum = (c: RGB) => 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];

export class Ring {
  private cells: Cell[];
  private g: CanvasRenderingContext2D;
  constructor(
    private c: HTMLCanvasElement,
    hours: Hour[],
    tz: string,
    private p: Paints,
    private u: Units,
    private look: Look,
  ) {
    this.g = c.getContext("2d")!;
    const hour = new Intl.DateTimeFormat("en-US", {
      hour: "numeric",
      timeZone: tz,
    });
    const h23 = new Intl.DateTimeFormat("en-US", {
      hour: "2-digit",
      hourCycle: "h23",
      timeZone: tz,
    });
    const name = new Intl.DateTimeFormat("en-US", {
      weekday: "short",
      timeZone: tz,
    });
    this.cells = hours.map((h) => {
      const d = new Date(h.start);
      const fall = fallOf(kindFor(h.short, h.isDay));
      return {
        temp: h.temp,
        pop: (h.pop ?? 0) / 100,
        color: p.part[fall],
        storm: fall === "storm" && (h.pop ?? 0) >= 15,
        day: h.isDay,
        clock: Number(h23.format(d)),
        label: hour.format(d),
        name: name.format(d).toUpperCase(),
      };
    });
  }

  fit() {
    const px = Math.round(
      this.c.clientWidth * Math.min(2.5, devicePixelRatio || 1),
    );
    if (px && this.c.width !== px) this.c.width = this.c.height = px;
    return px > 0;
  }

  draw(sel: number) {
    const { g, c, cells, p, look } = this;
    if (!c.width) return;
    const R = c.width / 2;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, c.width, c.width);
    g.translate(R, R);
    const last = cells.length - 1;
    const from = Math.max(0, sel - BACK);
    const to = Math.min(last, sel + AHEAD);
    /** Everything thins out where the ring's two ends meet. */
    const seen = (h: number) =>
      smooth(-BACK, -BACK + 1.1, h - sel) *
      (1 - smooth(AHEAD - 1.1, AHEAD, h - sel));
    const blend = (h: number) => {
      const i = Math.min(last - 1, Math.floor(h));
      return [cells[i], cells[i + 1], h - i] as const;
    };

    // The empty tracks.
    g.lineWidth = R * 0.111;
    g.strokeStyle = "rgb(255 255 255 / 0.035)";
    g.beginPath();
    g.arc(0, 0, R * 0.6775, 0, TURN);
    g.stroke();
    g.lineWidth = R * 0.004;
    for (const [r, a] of [
      [0.745, 0.12],
      [0.7975, 0.06],
      [0.85, 0.1],
    ]) {
      g.strokeStyle = `rgb(255 255 255 / ${a})`;
      g.beginPath();
      g.arc(0, 0, R * r, 0, TURN);
      g.stroke();
    }

    const STEP = 0.25;
    const a0 = Math.ceil(from / STEP) * STEP;
    // Temperature: a quarter hour at a time, each a hair longer than its place so no gap shows.
    g.lineWidth = R * 0.111;
    for (let h = a0; h < to; h += STEP) {
      const [a, b, k] = blend(h + STEP / 2);
      g.globalAlpha = seen(h);
      g.strokeStyle = css(p.temp(a.temp + (b.temp - a.temp) * k));
      g.beginPath();
      g.arc(0, 0, R * 0.6775, at(h - sel), at(h - sel + STEP) + 0.006);
      g.stroke();
    }
    // A curve of light across the band makes it read as enamel.
    g.globalAlpha = 1;
    const gloss = g.createRadialGradient(0, 0, R * 0.622, 0, 0, R * 0.733);
    gloss.addColorStop(0, "rgb(0 0 0 / 0.34)");
    gloss.addColorStop(0.3, "rgb(0 0 0 / 0)");
    gloss.addColorStop(0.72, "rgb(255 255 255 / 0.2)");
    gloss.addColorStop(0.86, "rgb(255 255 255 / 0.05)");
    gloss.addColorStop(1, "rgb(0 0 0 / 0.3)");
    g.strokeStyle = gloss;
    g.beginPath();
    g.arc(0, 0, R * 0.6775, at(from - sel), at(to - sel));
    g.stroke();

    // Rain chance: a wave standing on the ring, as tall as the chance.
    for (let h = a0; h < to; h += STEP) {
      const [a, b, k] = blend(h);
      const [a2, b2, k2] = blend(Math.min(last, h + STEP));
      const [v, w] = [
        a.pop + (b.pop - a.pop) * k,
        a2.pop + (b2.pop - a2.pop) * k2,
      ];
      if (v < 0.02 && w < 0.02) continue;
      const color = css(mix(a.color, b.color, k));
      const [x, y] = [at(h - sel), at(h - sel + STEP) + 0.004];
      const [r1, r2] = [R * (0.748 + 0.102 * v), R * (0.748 + 0.102 * w)];
      const put = (r: number, t: number) =>
        [Math.cos(t) * r, Math.sin(t) * r] as const;
      g.globalAlpha = seen(h) * (0.3 + 0.55 * Math.max(v, w));
      g.fillStyle = color;
      g.beginPath();
      g.moveTo(...put(R * 0.748, x));
      g.lineTo(...put(r1, x));
      g.lineTo(...put(r2, y));
      g.lineTo(...put(R * 0.748, y));
      g.fill();
      g.globalAlpha = seen(h);
      g.strokeStyle = color;
      g.lineWidth = R * 0.013;
      g.lineCap = "round";
      g.beginPath();
      g.moveTo(...put(r1, x));
      g.lineTo(...put(r2, y));
      g.stroke();
      g.lineCap = "butt";
    }

    // Daylight and night.
    g.lineWidth = R * 0.016;
    for (let h = Math.floor(from); h < to; h++) {
      const lo = Math.max(from, h);
      const cell = cells[h];
      g.globalAlpha = seen(h + 0.5) * (cell.day ? 0.95 : 0.5);
      g.strokeStyle = css(p.part[cell.day ? "day" : "night"]);
      g.beginPath();
      g.arc(
        0,
        0,
        R * 0.598,
        at(lo - sel),
        at(Math.min(to, h + 1) - sel) + 0.004,
      );
      g.stroke();
    }

    // Ticks and hours engraved in the metal, temperatures printed on the enamel.
    g.textAlign = "center";
    g.textBaseline = "middle";
    for (let h = Math.ceil(from); h <= to; h++) {
      const cell = cells[h];
      const t = at(h - sel);
      const three = cell.clock % 3 === 0;
      g.save();
      g.globalAlpha = seen(h);
      g.rotate(t + Math.PI / 2);
      if (three) {
        const midnight = cell.clock === 0;
        g.fillStyle = midnight ? look.accent : look.text;
        g.font = `${midnight ? 800 : 700} ${R * (midnight ? 0.074 : 0.064)}px ${look.font}`;
        const words = midnight
          ? cell.name
          : cell.clock === 12
            ? "NOON"
            : cell.label;
        g.fillText(words, 0, -R * 0.927);
        const c2 = p.temp(cell.temp);
        g.fillStyle = lum(c2) > 118 ? "rgb(8 12 20 / 0.92)" : "#fff";
        g.font = `800 ${R * 0.074}px ${look.font}`;
        g.fillText(`${temp(cell.temp, this.u)}`, 0, -R * 0.675);
      } else {
        g.fillStyle = look.dim;
        g.fillRect(-R * 0.004, -R * 0.952, R * 0.008, R * 0.05);
      }
      if (cell.storm && h % 2 === 0) bolt(g, R, css(p.part.storm));
      g.restore();
    }
    g.globalAlpha = 1;
  }
}

function bolt(g: CanvasRenderingContext2D, R: number, color: string) {
  g.translate(0, -R * 0.8);
  g.scale(R * 0.0042, R * 0.0042);
  g.beginPath();
  for (const [x, y] of [
    [2, -9],
    [-5, 2],
    [0, 2],
    [-2, 9],
    [5, -2],
    [0, -2],
  ])
    g.lineTo(x, y);
  g.closePath();
  g.strokeStyle = "rgb(8 10 18 / 0.8)";
  g.lineWidth = 2.4;
  g.stroke();
  g.fillStyle = color;
  g.fill();
}
