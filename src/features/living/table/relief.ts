import { css, mix, smooth, type RGB } from "../scales";
import type { Ground } from "./ground";

/**
 * The table itself: the ground as a round relief model in a brass rim, seen from the south. It is
 * drawn once, column by column from front to back, with real hills hiding what is behind them; the
 * depth of every pixel is kept so the wind can disappear behind a ridge too.
 */
export type Skin = {
  deep: RGB;
  mid: RGB;
  pale: RGB;
  metal: RGB;
  accent: RGB;
  text: string;
  font: string;
};

const D0 = 4;
const EYE = 2.5;
const RIM = 1.15;

export class Table {
  readonly h: number;
  private f: number;
  private top: number;
  private depth: Float32Array;
  private lift: number;

  constructor(
    readonly w: number,
    private g: Ground,
  ) {
    this.f = (w / 2) * 0.985 * ((D0 + 1) / RIM);
    // Mountains stand out as they do by eye; flat country keeps its small rolls.
    const rise = Math.max(1, g.hi - g.lo) / 1000 / g.km;
    this.lift = Math.min(15, 0.3 / rise) / 1000 / g.km;
    const far = (EYE * this.f) / (D0 + 1 + RIM);
    const tall = (0.17 * this.f) / (D0 + 1);
    this.top = far - tall - w * 0.05;
    this.h = Math.ceil(
      ((EYE + 0.2) * this.f) / (D0 + 1 - RIM) - this.top + w * 0.012,
    );
    this.depth = new Float32Array(this.w * this.h).fill(1e9);
  }

  /** Height of the ground on the table. */
  rise(x: number, z: number) {
    const { n, m, lo } = this.g;
    const u = Math.min(n - 1.001, Math.max(0, ((x + 1) / 2) * (n - 1)));
    const v = Math.min(n - 1.001, Math.max(0, ((1 - z) / 2) * (n - 1)));
    const [i, j] = [u | 0, v | 0];
    const [a, b] = [u - i, v - j];
    const o = j * n + i;
    return (
      ((m[o] * (1 - a) + m[o + 1] * a) * (1 - b) +
        (m[o + n] * (1 - a) + m[o + n + 1] * a) * b -
        lo) *
      this.lift
    );
  }
  /** Table to picture: east, north and height, each in table radii. */
  see(x: number, z: number, y = 0): [number, number, number] {
    const d = D0 + 1 + z;
    return [
      this.w / 2 + (x * this.f) / d,
      ((EYE - y) * this.f) / d - this.top,
      d,
    ];
  }
  /** Picture to table, at the height of the rim. */
  under(sx: number, sy: number): [number, number] {
    const d = (EYE * this.f) / (sy + this.top);
    return [((sx - this.w / 2) * d) / this.f, d - D0 - 1];
  }
  hidden(sx: number, sy: number, d: number) {
    const [x, y] = [sx | 0, sy | 0];
    return (
      x < 0 ||
      y < 0 ||
      x >= this.w ||
      y >= this.h ||
      d > this.depth[y * this.w + x] + 0.05
    );
  }

  /** Draws the whole table, giving the phone a breath every few thousandths of a second. */
  async paint(c: HTMLCanvasElement, skin: Skin, live: () => boolean) {
    const own = document.createElement("canvas");
    own.width = this.w;
    own.height = this.h;
    const g = own.getContext("2d")!;
    this.rim(g, skin);
    const img = g.createImageData(this.w, this.h);
    const out = img.data;
    const lit = this.light();
    const STEPS = 460;
    let t0 = performance.now();
    for (let sx = 0; sx < this.w; sx++) {
      if (performance.now() - t0 > 6) {
        await new Promise((r) => setTimeout(r, 3));
        if (!live()) return false;
        t0 = performance.now();
      }
      let floor = this.h;
      let first = true;
      const slope = (sx - this.w / 2) / this.f;
      for (let k = 0; k <= STEPS; k++) {
        const d = D0 + (k / STEPS) * 2;
        const [x, z] = [slope * d, d - D0 - 1];
        if (x * x + z * z > 1) continue;
        const y = this.rise(x, z);
        const sy = ((EYE - y) * this.f) / d - this.top;
        if (first) {
          first = false;
          // The cut edge of the model, in layers like rock.
          const base = Math.min(
            this.h,
            ((EYE + 0.035) * this.f) / d - this.top,
          );
          for (let p = Math.max(0, Math.ceil(sy)); p < base; p++) {
            const deep = (p - sy) / Math.max(1, base - sy);
            const band =
              0.5 + 0.5 * Math.sin((p - sy) * 0.5 + Math.sin(x * 9) * 1.4);
            const k3 =
              (0.32 + 0.16 * band) * (1 - 0.55 * deep) * (0.75 - 0.3 * x);
            this.put(out, sx, p, mix(skin.deep, skin.mid, k3), d);
          }
          floor = Math.min(floor, Math.ceil(sy));
        }
        if (sy >= floor) continue;
        const k2 = this.pick(lit, x, z);
        let c3 = mix(skin.deep, skin.mid, Math.min(1, k2 * 1.45));
        c3 = mix(c3, skin.pale, smooth(0.62, 1, k2) * 0.62);
        // Air between here and the far side.
        c3 = mix(c3, skin.mid, 0.2 * smooth(-0.2, 1, z));
        const edge = 1 - 0.45 * smooth(0.86, 1, Math.hypot(x, z));
        const rgb: RGB = [c3[0] * edge, c3[1] * edge, c3[2] * edge];
        for (let p = Math.max(0, Math.ceil(sy)); p < floor; p++)
          this.put(out, sx, p, rgb, d);
        floor = Math.ceil(sy);
      }
    }
    // The model goes on its own sheet, so the rim shows through where there is no ground.
    const sheet = document.createElement("canvas");
    sheet.width = this.w;
    sheet.height = this.h;
    sheet.getContext("2d")!.putImageData(img, 0, 0);
    g.drawImage(sheet, 0, 0);
    this.names(g, skin, true);
    c.width = this.w;
    c.height = this.h;
    c.getContext("2d")!.drawImage(own, 0, 0);
    return true;
  }
  private pick(a: Float32Array, x: number, z: number) {
    const { n } = this.g;
    const u = Math.min(n - 1.001, Math.max(0, ((x + 1) / 2) * (n - 1)));
    const v = Math.min(n - 1.001, Math.max(0, ((1 - z) / 2) * (n - 1)));
    const [i, j] = [u | 0, v | 0];
    const [p, q] = [u - i, v - j];
    const o = j * n + i;
    return (
      (a[o] * (1 - p) + a[o + 1] * p) * (1 - q) +
      (a[o + n] * (1 - p) + a[o + n + 1] * p) * q
    );
  }
  /** Sunlight on every cell, dimmer in the hollows, which see less of the sky. */
  private light() {
    const { n, m, lo } = this.g;
    const low = this.low();
    const sun = norm([-0.62, 0.62, 0.42]);
    const out = new Float32Array(n * n);
    const step = 4 / (n - 1) / this.lift;
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const o = j * n + i;
        const [l, r] = [i ? o - 1 : o, i < n - 1 ? o + 1 : o];
        const [t, b] = [j ? o - n : o, j < n - 1 ? o + n : o];
        const [nx, nz] = [(m[l] - m[r]) / step, (m[b] - m[t]) / step];
        const nl = Math.hypot(nx, 1, nz);
        const k = Math.max(0, (nx * sun[0] + sun[1] + nz * sun[2]) / nl);
        const [x, z] = [(i / (n - 1)) * 2 - 1, 1 - (j / (n - 1)) * 2];
        out[o] =
          k *
          (0.55 +
            0.45 * smooth(-0.05, 0.04, (m[o] - lo) * this.lift - low(x, z)));
      }
    return out;
  }
  private put(out: Uint8ClampedArray, x: number, y: number, c: RGB, d: number) {
    const i = y * this.w + x;
    this.depth[i] = d;
    out[i * 4] = c[0];
    out[i * 4 + 1] = c[1];
    out[i * 4 + 2] = c[2];
    out[i * 4 + 3] = 255;
  }
  /** The ground with its small shapes smoothed away, to know a hollow from a hill. */
  private low() {
    const N = 28;
    const a = new Float32Array(N * N);
    const at = (x: number, z: number) => this.rise(x, z);
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        let sum = 0;
        for (let k = 0; k < 25; k++)
          sum += at(
            (i / (N - 1)) * 2 - 1 + ((k % 5) - 2) * 0.07,
            1 - (j / (N - 1)) * 2 + (((k / 5) | 0) - 2) * 0.07,
          );
        a[j * N + i] = sum / 25;
      }
    return (x: number, z: number) => {
      const u = Math.min(N - 1.001, Math.max(0, ((x + 1) / 2) * (N - 1)));
      const v = Math.min(N - 1.001, Math.max(0, ((1 - z) / 2) * (N - 1)));
      const [i, j] = [u | 0, v | 0];
      const o = j * N + i;
      return (
        (a[o] * (1 - u + i) + a[o + 1] * (u - i)) * (1 - v + j) +
        (a[o + N] * (1 - u + i) + a[o + N + 1] * (u - i)) * (v - j)
      );
    };
  }

  /** A circle on the table, as a path on the picture. */
  loop(g: CanvasRenderingContext2D, r: number, y = 0, from = 0, to = 360) {
    for (let a = from; a <= to; a += 3) {
      const t = (a * Math.PI) / 180;
      const [sx, sy] = this.see(Math.sin(t) * r, Math.cos(t) * r, y);
      if (a === from) g.moveTo(sx, sy);
      else g.lineTo(sx, sy);
    }
  }
  private rim(g: CanvasRenderingContext2D, k: Skin) {
    const w = this.w;
    const metal = g.createLinearGradient(0, 0, w, this.h * 0.5);
    const [dark, mid, light] = [
      mix([12, 14, 20], k.metal, 0.16),
      mix([22, 25, 34], k.metal, 0.4),
      mix([70, 74, 86], k.metal, 0.75),
    ];
    for (const [at, c] of [
      [0, dark],
      [0.16, mid],
      [0.27, light],
      [0.36, mid],
      [0.55, dark],
      [0.74, mid],
      [0.84, light],
      [0.92, mid],
      [1, dark],
    ] as const)
      metal.addColorStop(at, css(c));
    // Its shadow, then the side of the table, then the top of the rim.
    for (let i = 0; i < 6; i++) {
      g.fillStyle = "rgb(0 0 0 / 0.1)";
      g.beginPath();
      this.loop(g, RIM * (0.94 + i * 0.012), -0.2);
      g.fill();
    }
    g.fillStyle = css(mix([6, 7, 11], k.metal, 0.12));
    g.beginPath();
    this.loop(g, RIM, -0.075);
    g.fill();
    g.fillStyle = metal;
    g.beginPath();
    this.loop(g, RIM, -0.055);
    g.fill();
    g.fillStyle = "rgb(0 0 0 / 0.5)";
    g.beginPath();
    this.loop(g, RIM, -0.012);
    g.fill();
    g.fillStyle = metal;
    g.beginPath();
    this.loop(g, RIM);
    g.fill();
    g.strokeStyle = "rgb(255 255 255 / 0.32)";
    g.lineWidth = w * 0.0016;
    g.beginPath();
    this.loop(g, RIM * 0.997);
    g.stroke();
    // The well the model sits in.
    g.fillStyle = css(mix([4, 6, 10], k.deep, 0.5));
    g.beginPath();
    this.loop(g, 1.012);
    g.fill();
    g.strokeStyle = "rgb(0 0 0 / 0.75)";
    g.lineWidth = w * 0.004;
    g.stroke();
    for (let a = 0; a < 360; a += 7.5) {
      const t = (a * Math.PI) / 180;
      const long = a % 45 === 0;
      const [p, q] = [long ? 1.03 : 1.045, 1.075].map((r) =>
        this.see(Math.sin(t) * r, Math.cos(t) * r),
      );
      if (a % 90 === 0) continue;
      g.strokeStyle = long ? css(k.accent, 0.9) : "rgb(255 255 255 / 0.42)";
      g.lineWidth = w * (long ? 0.0034 : 0.002);
      g.beginPath();
      g.moveTo(p[0], p[1]);
      g.lineTo(q[0], q[1]);
      g.stroke();
    }
    this.names(g, k, false);
  }
  private names(g: CanvasRenderingContext2D, k: Skin, north: boolean) {
    const w = this.w;
    g.textAlign = "center";
    g.textBaseline = "middle";
    for (const [word, a] of [
      ["N", 0],
      ["E", 90],
      ["S", 180],
      ["W", 270],
    ] as const) {
      if ((a === 0) !== north) continue;
      const t = (a * Math.PI) / 180;
      const [sx, at, d] = this.see(Math.sin(t) * 1.082, Math.cos(t) * 1.082);
      let sy = at;
      // Hills on the far side would hide the N, so it stands on top of them.
      if (north)
        for (let z = 0.2; z < 1; z += 0.02)
          for (const x of [-0.04, 0, 0.04])
            sy = Math.min(
              sy,
              this.see(x, z, this.rise(x, z))[1] - (0.075 * this.f) / d,
            );
      g.save();
      g.translate(sx, sy);
      g.scale(1, 0.72);
      g.font = `800 ${((0.122 * this.f) / d) | 0}px ${k.font}`;
      g.fillStyle = "rgb(0 0 0 / 0.75)";
      g.fillText(word, 0, w * 0.003);
      g.fillStyle = word === "N" ? css(k.accent) : k.text;
      g.fillText(word, 0, 0);
      g.restore();
    }
  }
}
const norm = (v: [number, number, number]) => {
  const l = Math.hypot(...v);
  return v.map((x) => x / l) as [number, number, number];
};
