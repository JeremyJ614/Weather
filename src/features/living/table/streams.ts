import { css, type Paints } from "../scales";
import { airAt, toward, type Flow } from "./flow";
import type { Table } from "./relief";

/** The wind over the table: threads of light that follow the flow, each with a short tail. */
const TAIL = 15;
const TINTS = 7;

export class Streams {
  private pos: Float32Array;
  private life: Float32Array;
  private fast: Float32Array;
  private head = 0;
  private wait = 0;
  constructor(
    private table: Table,
    private flow: Flow,
    private count: number,
  ) {
    this.pos = new Float32Array(count * TAIL * 2);
    this.life = new Float32Array(count);
    this.fast = new Float32Array(count);
    for (let i = 0; i < count; i++) this.born(i, true);
  }
  private born(i: number, anywhere = false, e = 0, n = 0) {
    // New threads start a little upwind of the middle as often as not, so the table never empties.
    const r = Math.sqrt(Math.random()) * 0.97;
    const a = Math.random() * Math.PI * 2;
    let [x, z] = [Math.cos(a) * r, Math.sin(a) * r];
    if (!anywhere && Math.random() < 0.6 && x * e + z * n > 0)
      [x, z] = [-x, -z];
    for (let k = 0; k < TAIL; k++) {
      this.pos[(i * TAIL + k) * 2] = x;
      this.pos[(i * TAIL + k) * 2 + 1] = z;
    }
    this.life[i] = 0.5 + Math.random() * 2.6;
  }

  /** `tail` steps of the clock, so the tails are as long on a slow screen as on a fast one. */
  step(ms: number, from: number, mph: number) {
    const [e, n] = toward(from);
    const pace = mph < 0.5 ? 0.02 : 0.1 + mph * 0.0125;
    const dt = Math.min(50, ms) / 1000;
    this.wait += ms;
    const mark = this.wait >= 30;
    if (mark) {
      this.wait = 0;
      this.head = (this.head + 1) % TAIL;
    }
    for (let i = 0; i < this.count; i++) {
      const now = (i * TAIL + this.head) * 2;
      const was = mark ? (i * TAIL + ((this.head + TAIL - 1) % TAIL)) * 2 : now;
      const [x, z] = [this.pos[was], this.pos[was + 1]];
      const [u, v] = airAt(this.flow, x, z, e, n);
      const [nx, nz] = [x + u * pace * dt, z + v * pace * dt];
      this.fast[i] = Math.hypot(u, v);
      this.pos[now] = nx;
      this.pos[now + 1] = nz;
      this.life[i] -= dt;
      if (nx * nx + nz * nz > 0.985 || this.life[i] < 0)
        this.born(i, false, e, n);
    }
  }

  draw(g: CanvasRenderingContext2D, mph: number, p: Paints) {
    const { table, count, pos, head } = this;
    const w = table.w;
    const bins: Path2D[] = [];
    g.lineCap = "round";
    for (let i = 0; i < count; i++) {
      const tint = Math.min(
        TINTS - 1,
        Math.max(0, Math.round((this.fast[i] - 0.55) * TINTS * 0.95)),
      );
      let old: [number, number] | null = null;
      for (let k = 0; k < TAIL; k++) {
        const o = (i * TAIL + ((head + 1 + k) % TAIL)) * 2;
        const [x, z] = [pos[o], pos[o + 1]];
        const [sx, sy, d] = table.see(x, z, table.rise(x, z) + 0.012);
        if (table.hidden(sx, sy, d)) {
          old = null;
          continue;
        }
        if (old && Math.abs(old[0] - sx) + Math.abs(old[1] - sy) < w * 0.09) {
          const b = tint * 5 + Math.min(4, (k / 3) | 0);
          const path = (bins[b] ??= new Path2D());
          path.moveTo(old[0], old[1]);
          path.lineTo(sx, sy);
        }
        old = [sx, sy];
      }
    }
    bins.forEach((path, b) => {
      const age = b % 5;
      const speed = mph * (0.55 + ((b / 5) | 0) / (TINTS * 0.95));
      g.strokeStyle = css(p.wind(speed), [0.08, 0.2, 0.38, 0.62, 0.95][age]);
      g.lineWidth = w * [0.0022, 0.0026, 0.003, 0.0036, 0.0042][age];
      g.stroke(path);
    });
  }
}
