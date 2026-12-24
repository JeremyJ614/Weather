/**
 * One strike, the way lightning does it: a faint stepped leader feels its way down and branches,
 * touches, and the whole channel lights up; a second stroke runs down the same path. Sparks fall
 * off what it hit and skitter over the floor. Canvas lines only, over in a second and a half.
 */
type P = [x: number, y: number];
type Bough = { pts: P[]; from: number; w: number };
type Spark = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  left: number;
  all: number;
};

const rnd = (a: number, b: number) => a + Math.random() * (b - a);

/** A crooked line between two points: every middle is pushed aside, less each time. */
export function crooked(a: P, b: P, rough: number, depth: number): P[] {
  let pts = [a, b];
  let off = Math.hypot(b[0] - a[0], b[1] - a[1]) * rough;
  for (let d = 0; d < depth; d++) {
    const next: P[] = [pts[0]];
    for (let i = 1; i < pts.length; i++) {
      const [p, q] = [pts[i - 1], pts[i]];
      next.push(
        [
          (p[0] + q[0]) / 2 + rnd(-off, off),
          (p[1] + q[1]) / 2 + rnd(-off, off) * 0.5,
        ],
        q,
      );
    }
    pts = next;
    off *= 0.54;
  }
  return pts;
}

/** The main channel first, then its boughs with the point of the way down where each sets off. */
export function grow(from: P, to: P, boughs = 7): Bough[] {
  const main = crooked(from, to, 0.11, 6);
  const out: Bough[] = [{ pts: main, from: 0, w: 1 }];
  for (let k = 0; k < boughs; k++) {
    const at = 0.14 + (k / boughs) * 0.66 + rnd(-0.03, 0.03);
    const p = main[Math.floor(main.length * at)];
    const side = k % 2 ? 1 : -1;
    const reach = (to[1] - from[1]) * rnd(0.12, 0.3) * (1.1 - at * 0.6);
    const q: P = [p[0] + side * reach * rnd(0.6, 1.15), p[1] + reach];
    const arm = crooked(p, q, 0.15, 4);
    out.push({ pts: arm, from: at, w: 0.5 });
    if (k % 3 === 0) {
      const r = arm[Math.floor(arm.length * 0.55)];
      out.push({
        pts: crooked(
          r,
          [r[0] + side * reach * 0.2, r[1] + reach * 0.62],
          0.16,
          3,
        ),
        from: at + 0.12,
        w: 0.3,
      });
    }
  }
  return out;
}

const LEAD = 190;
const SECOND = 150;

export function strike(
  cv: HTMLCanvasElement,
  o: {
    w: number;
    h: number;
    dpr: number;
    /** What it hits, where it comes from, and the floor under it. */
    to: P;
    from: P;
    floor: number;
    /** The tier's color, "#rrggbb". */
    tint: string;
    sparks: number;
    /** Bright dust that keeps sinking for a while. */
    dust: number;
    /** The channel lights up; `n` counts the strokes. */
    lit: (n: number) => void;
    done: () => void;
  },
): () => void {
  const g = cv.getContext("2d")!;
  cv.width = Math.round(o.w * o.dpr);
  cv.height = Math.round(o.h * o.dpr);
  g.scale(o.dpr, o.dpr);
  g.lineCap = g.lineJoin = "round";
  const tree = grow(o.from, o.to);
  const thick = Math.max(2.8, Math.min(o.w, 560) / 112);
  const sparks: Spark[] = [];
  const dust = Array.from({ length: o.dust }, () => ({
    x: rnd(0, o.w),
    y: rnd(-o.h * 0.5, o.h * 0.35),
    v: rnd(26, 70),
    s: rnd(0.8, 2),
    p: rnd(0, 6.3),
  }));

  const trace = (pts: P[], upto: number) => {
    g.beginPath();
    g.moveTo(pts[0][0], pts[0][1]);
    const n = Math.max(1, Math.ceil((pts.length - 1) * Math.min(1, upto)));
    for (let i = 1; i <= n; i++) g.lineTo(pts[i][0], pts[i][1]);
  };
  const channel = (b: Bough, bright: number, upto = 1) => {
    const w = thick * b.w;
    for (const [m, c, a] of [
      [13, "#4f7bff", 0.09],
      [6, "#7fa4ff", 0.16],
      [2.6, "#c3d6ff", 0.4],
      [1, "#ffffff", 1],
    ] as const) {
      g.lineWidth = w * m;
      g.strokeStyle = c;
      g.globalAlpha = Math.min(1, a * bright);
      trace(b.pts, upto);
      g.stroke();
    }
  };
  const burst = (n: number) => {
    for (let i = 0; i < n; i++) {
      // Most fly off the crown, the rest where the current leaves the stand.
      const low = i % 5 < 2;
      const a = low
        ? rnd(-Math.PI, 0) * 0.94 - 0.1
        : rnd(-Math.PI * 1.05, Math.PI * 0.05);
      const v = low ? rnd(120, 520) : rnd(160, 760);
      const all = rnd(0.5, 1.35);
      sparks.push({
        x: o.to[0] + (low ? rnd(-1, 1) * o.w * 0.12 : 0),
        y: low ? o.floor - 4 : o.to[1],
        vx: Math.cos(a) * v,
        vy: Math.sin(a) * v,
        left: all,
        all,
      });
    }
  };

  let raf = 0;
  let born = 0;
  let was = 0;
  let strokes = 0;
  const frame = (now: number) => {
    born ||= now;
    const t = now - born;
    const dt = Math.min(0.034, (now - (was || now)) / 1000);
    was = now;
    g.clearRect(0, 0, o.w, o.h);
    g.globalCompositeOperation = "lighter";

    if (t < LEAD) {
      const k = (t / LEAD) ** 1.4;
      channel(tree[0], 0.34, k);
      for (const b of tree.slice(1))
        if (k > b.from) channel(b, 0.3, (k - b.from) / 0.3);
    } else {
      if (strokes === 0 || (strokes === 1 && t > LEAD + SECOND)) {
        o.lit(strokes);
        burst(Math.round(o.sparks * (strokes ? 0.35 : 0.65)));
        strokes++;
      }
      const a = t - LEAD;
      const main = Math.max(
        Math.exp(-a / 62),
        a > SECOND ? 0.8 * Math.exp(-(a - SECOND) / 120) : 0,
      );
      // Only the channel carries the second stroke; the boughs die with the first.
      if (main > 0.01) channel(tree[0], main * 1.25);
      const arms = Math.exp(-a / 74);
      if (arms > 0.02) for (const b of tree.slice(1)) channel(b, arms);
    }

    // Hot, cooling, almost out: three strokes of paint whatever the number of sparks.
    let alive = 0;
    for (const s of sparks) {
      s.left -= dt;
      if (s.left <= 0) continue;
      alive++;
      s.vy += 1500 * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      if (s.y > o.floor && s.vy > 0) {
        s.y = o.floor;
        s.vy *= -0.42;
        s.vx *= 0.68;
      }
    }
    if (alive)
      for (const [lo, hi, c, w, a] of [
        [0, 0.34, o.tint, 1.1, 0.55],
        [0.34, 0.68, o.tint, 1.7, 1],
        [0.68, 1.01, "#ffffff", 2, 1],
      ] as const) {
        g.beginPath();
        for (const s of sparks) {
          const k = s.left / s.all;
          if (s.left <= 0 || k < lo || k >= hi) continue;
          g.moveTo(s.x, s.y);
          g.lineTo(s.x - s.vx * 0.02, s.y - s.vy * 0.02);
        }
        g.globalAlpha = a;
        g.strokeStyle = c;
        g.lineWidth = w;
        g.stroke();
      }

    const DUST = 4200;
    if (dust.length && t > LEAD && t < DUST) {
      const fade = Math.min(1, (t - LEAD) / 700, (DUST - t) / 1300);
      g.fillStyle = o.tint;
      for (const d of dust) {
        d.y += d.v * dt;
        g.globalAlpha =
          fade * (0.35 + 0.65 * Math.abs(Math.sin(t / 260 + d.p)));
        g.fillRect(d.x + Math.sin(t / 900 + d.p) * 9, d.y, d.s, d.s);
      }
    }
    if (t < 760 || alive || (dust.length && t < DUST))
      raf = requestAnimationFrame(frame);
    else {
      g.clearRect(0, 0, o.w, o.h);
      o.done();
    }
  };
  raf = requestAnimationFrame(frame);
  return () => cancelAnimationFrame(raf);
}
