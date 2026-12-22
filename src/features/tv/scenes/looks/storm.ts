import { type HudCtx, alpha } from "../video/clip";
import { mix, rng } from "../video/skyart";
import { bolt } from "../video/wow";
import {
  HEAD,
  HEAD_X,
  type Win,
  clamp,
  cloudTone,
  cumulus,
  glow,
  lerp,
  puff,
  rain,
  thunderhead,
} from "./art";

type G = CanvasRenderingContext2D;

/** The shapes the outlook's storm modes take from the road. */
export type Kind = "supercell" | "line" | "pulse" | "fair";
export const kindOf = (mode: string): Kind =>
  /^Lines|lines$/i.test(mode) && !/^Supercell/.test(mode)
    ? "line"
    : /upercell/.test(mode)
      ? "supercell"
      : /luster|Multicell/.test(mode)
        ? "line"
        : "pulse";

export type Storm = {
  kind: Kind;
  /** How much rain wraps around it: "HP", "Classic", "LP" (supercells only). */
  flavor: string;
  hail: number;
  /** The sun's height at the peak hour. */
  alt: number;
  seed: number;
};

/** Where the updraft stands in the box, its base and how wide it is. */
export const body = (b: Win) => ({
  cx: b.x + b.w * 0.5,
  base: b.y + b.h * 0.8,
  r: Math.min(b.w * 0.3, b.h * 0.66),
});

const SHAPE: [number, number][] = [
  [0, 1.28],
  [0.14, 0.86],
  [0.36, 0.7],
  [0.58, 0.86],
  [0.76, 1.08],
  [0.9, 0.96],
  [1, 0.8],
];
/** The updraft's half width down its height: a bell, flaring under the anvil. */
function girth(t: number) {
  let i = 0;
  while (i < SHAPE.length - 2 && t > SHAPE[i + 1][0]) i++;
  const [a, va] = SHAPE[i];
  const [z, vz] = SHAPE[i + 1];
  const k = clamp((t - a) / (z - a));
  return lerp(va, vz, k * k * (3 - 2 * k));
}

/** A curtain of rain from the cloud to the ground, denser in its middle. */
function curtain(
  g: G,
  x0: number,
  x1: number,
  top: number,
  foot: number,
  c: string,
  a: number,
  seed: number,
) {
  const r = rng(seed);
  const w = x1 - x0;
  const lean = (foot - top) * 0.16;
  for (let i = 0; i < 46; i++) {
    const t = (i + r()) / 46;
    const thick = Math.sin(Math.PI * t) ** 0.7;
    const x = x0 + t * w;
    const ww = w * (0.05 + 0.05 * r());
    const gr = g.createLinearGradient(0, top, 0, foot);
    const aa = a * thick * (0.13 + 0.12 * r());
    gr.addColorStop(0, alpha(c, 0));
    gr.addColorStop(0.12, alpha(c, aa));
    gr.addColorStop(0.75, alpha(c, aa * 0.9));
    gr.addColorStop(1, alpha(c, aa * 0.5));
    g.fillStyle = gr;
    g.beginPath();
    g.moveTo(x, top);
    g.lineTo(x + ww, top);
    g.lineTo(x + ww - lean, foot);
    g.lineTo(x - lean, foot);
    g.fill();
  }
}

/** Paints on a clear canvas of its own, then lays it down at `x`, `y` (clouds cut their own bases). */
function apart(
  g: G,
  x: number,
  y: number,
  w: number,
  h: number,
  paint: (g: G) => void,
) {
  const k = g.getTransform().a || 1;
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w * k));
  c.height = Math.max(1, Math.round(h * k));
  const q = c.getContext("2d")!;
  q.scale(k, k);
  paint(q);
  g.drawImage(c, x, y, w, h);
}

/** The storm's own colors: never so dark after sunset that its shape is lost. */
const toneOf = (alt: number) => {
  const c = cloudTone(Math.max(alt, -8), 0.86);
  const k = clamp((-alt - 4) / 8);
  return {
    lit: mix(c.lit, "#7f8fc4", 0.45 * k),
    mid: mix(c.mid, "#3a4672", 0.6 * k),
    shade: mix(c.shade, "#131a33", 0.5 * k),
  };
};

/** Everything about the storm that holds still, drawn in the canvas's own pixels. */
export function paintStorm(g: G, W: number, b: Win, s: Storm, u: number) {
  const c = toneOf(s.alt);
  const r = rng(s.seed);
  const ground = b.y + b.h;
  if (s.kind === "fair") {
    const f = cloudTone(s.alt);
    for (const [x, y, k, n] of [
      [0.12, 0.3, 0.42, 3],
      [0.62, 0.14, 0.52, 8],
      [0.4, 0.52, 0.28, 5],
      [0.88, 0.5, 0.3, 11],
    ]) {
      const h = b.h * k;
      apart(
        g,
        b.x + b.w * x - h * 0.9,
        b.y + b.h * y - h * 0.3,
        h * 2.1,
        h,
        (q) => cumulus(q, h * 2.1, h, n, f),
      );
    }
    return;
  }
  if (s.kind === "pulse") {
    const h = b.h * 0.98;
    apart(
      g,
      b.x + b.w * 0.5 - h * HEAD * HEAD_X,
      b.y + b.h * 0.02,
      h * HEAD,
      h,
      (q) => thunderhead(q, h, s.seed, cloudTone(s.alt, 0.35)),
    );
    curtain(
      g,
      b.x + b.w * 0.5 - h * 0.14,
      b.x + b.w * 0.5 + h * 0.26,
      b.y + b.h * 0.86,
      ground,
      c.mid,
      1,
      5,
    );
    return;
  }
  const { cx, base, r: R } = body(b);
  const top = b.y + b.h * 0.05;
  const wet = s.hail >= 1.75 ? mix(c.mid, "#3f7f78", 0.42) : c.mid;

  // The anvil: a ceiling spreading past both edges, darkest over the storm.
  for (let i = 0; i < 150; i++) {
    const t = r();
    const x = -W * 0.06 + t * W * 1.12;
    const far = Math.abs(x - cx) / W;
    const y = top + b.h * (0.02 + 0.13 * r() * (1.15 - far)) - b.h * 0.06 * far;
    g.save();
    g.translate(x, y);
    g.scale(3.1, 0.62);
    const day = x < cx ? 0.4 * (1 - r() * 0.5) : 0.12;
    puff(
      g,
      0,
      0,
      b.h * (0.085 + 0.05 * r()),
      mix(mix(c.shade, c.mid, 0.6), c.lit, day * (0.5 + far)),
      0.62,
    );
    g.restore();
  }
  // Pouches hanging under it on the sunny side.
  for (let i = 0; i < 34; i++) {
    const t = i / 34;
    const x = cx - R * 1.1 - t * (cx - R * 0.7);
    const y = top + b.h * (0.13 + 0.035 * Math.sin(i * 2.4)) - b.h * 0.05 * t;
    puff(g, x, y, b.h * (0.03 + 0.014 * r()), mix(c.mid, c.lit, 0.42), 0.55);
  }

  if (s.kind === "line") {
    // A shelf: long curved tiers reaching across the whole view, the rain behind it.
    curtain(
      g,
      -W * 0.1,
      W * 1.2,
      base - b.h * 0.12,
      ground,
      mix(wet, c.shade, 0.3),
      1.9,
      9,
    );
    const tiers = 8;
    for (let k = 0; k < tiers; k++) {
      const t = k / (tiers - 1);
      const y0 = lerp(b.y + b.h * 0.34, base, t ** 0.8);
      const tone = mix(c.mid, c.shade, 0.15 + 0.55 * t + (k % 2 ? 0.18 : 0));
      for (let i = 0; i < 74; i++) {
        const q = i / 73;
        const x = -W * 0.05 + q * W * 1.1;
        const bow = ((x - cx) / W) ** 2;
        g.save();
        g.translate(
          x,
          y0 - bow * b.h * (1.15 - 0.45 * t) + (r() - 0.5) * b.h * 0.012,
        );
        g.scale(2.7, 0.8);
        puff(g, 0, 0, b.h * (0.052 + 0.02 * r()), tone, 0.86);
        g.restore();
      }
      // The lit lip of each tier.
      g.strokeStyle = alpha(mix(c.lit, c.mid, 0.25), 0.4 - 0.25 * t);
      g.lineWidth = 3 * u;
      g.beginPath();
      for (let i = 0; i <= 60; i++) {
        const x = -W * 0.05 + (i / 60) * W * 1.1;
        const bow = ((x - cx) / W) ** 2;
        g[i ? "lineTo" : "moveTo"](
          x,
          y0 -
            b.h * 0.034 -
            bow * b.h * (1.15 - 0.45 * t) +
            Math.sin(i * 0.9 + k) * 2.4 * u,
        );
      }
      g.stroke();
    }
    return;
  }

  // Rain and hail behind the updraft (around it, for a high precipitation storm).
  const hp = s.flavor === "HP";
  const lp = s.flavor === "LP";
  // The dark mass downwind that the rain falls from, thinning toward its far edge.
  const run = lp ? 1.5 : 2.7;
  for (let i = 0; i < 210; i++) {
    const t = r() ** 0.85;
    const x = cx + R * (0.2 + run * t);
    const roof = lerp(top + b.h * 0.12, base - b.h * 0.42, t * 0.55);
    const floor = base - b.h * (0.05 + 0.1 * t + 0.02 * Math.sin(t * 17));
    const v = r();
    g.save();
    g.translate(x, lerp(roof, floor, v));
    g.scale(2.1, 0.8);
    puff(
      g,
      0,
      0,
      b.h * (0.07 + 0.045 * r()),
      mix(mix(c.mid, c.shade, 0.5 + 0.4 * v), "#0a1018", 0.12),
      0.6 * (1 - t ** 2.2),
    );
    g.restore();
  }
  curtain(
    g,
    cx + R * (hp ? -0.35 : 0.34),
    cx + R * (lp ? 1.25 : 2.35),
    base - b.h * 0.16,
    ground,
    mix(wet, c.shade, hp ? 0.45 : 0.22),
    lp ? 0.7 : hp ? 2.4 : 1.7,
    s.seed + 3,
  );
  if (s.hail >= 1)
    curtain(
      g,
      cx + R * 0.44,
      cx + R * 0.92,
      base - b.h * 0.05,
      ground,
      "#e6f1f7",
      0.85,
      s.seed + 5,
    );

  // The updraft: tier on tier, each a disc with a lit lip and a dark underside.
  const N = 17;
  for (let k = 0; k < N; k++) {
    const t = k / (N - 1);
    const rx = R * girth(t) * (0.97 + 0.06 * Math.sin(k * 2.3 + s.seed));
    const ry = b.h * 0.032 + rx * 0.07;
    const x = cx + Math.sin(k * 1.9 + s.seed) * R * 0.03;
    const y = lerp(top + b.h * 0.05, base, t ** 0.94);
    const tone = mix(c.mid, c.shade, 0.08 + 0.42 * t + (k % 2 ? 0.2 : 0));
    const n = 40;
    for (let j = 0; j < n; j++) {
      const q = (j / (n - 1)) * 2 - 1;
      const edge = Math.sqrt(Math.max(0, 1 - q * q));
      const side = clamp((q + 1) / 2);
      g.save();
      g.translate(x + q * rx, y + edge * ry * 0.5 + (r() - 0.5) * ry * 0.4);
      g.scale(1.9, 0.92);
      puff(
        g,
        0,
        0,
        ry * (0.78 + 0.42 * r()),
        mix(
          mix(tone, c.lit, 0.42 * (1 - side) ** 1.6),
          c.shade,
          0.45 * side ** 1.4,
        ),
        0.9,
      );
      g.restore();
    }
    // Its lip and its shade.
    for (const [dy, col, a, lw] of [
      [-0.32, mix(c.lit, "#ffffff", 0.12), 0.3, 0.13],
      [0.86, "#05070d", 0.42, 0.3],
    ] as [number, string, number, number][]) {
      const gr = g.createLinearGradient(x - rx, 0, x + rx, 0);
      gr.addColorStop(0, alpha(col, 0));
      gr.addColorStop(dy < 0 ? 0.16 : 0.4, alpha(col, a));
      gr.addColorStop(1, alpha(col, 0));
      g.strokeStyle = gr;
      g.lineWidth = Math.max(1, ry * lw);
      g.beginPath();
      g.ellipse(
        x,
        y + ry * dy,
        rx * 0.97,
        ry * 0.62,
        0,
        Math.PI * 0.04,
        Math.PI * 0.96,
      );
      g.stroke();
    }
  }
  // The rain-free base, the wall cloud under it and the tail reaching for the rain.
  for (let i = 0; i < 60; i++) {
    const q = r() * 2 - 1;
    g.save();
    g.translate(cx + q * R * 0.86, base + b.h * (0.02 + 0.018 * r()));
    g.scale(2.4, 0.5);
    puff(
      g,
      0,
      0,
      b.h * (0.036 + 0.014 * r()),
      mix(c.shade, "#04060c", 0.4),
      0.9,
    );
    g.restore();
  }
  for (let i = 0; i < 74; i++) {
    const t = r();
    const q = r() * 2 - 1;
    g.save();
    g.translate(
      cx - R * 0.16 + q * R * (0.4 - 0.2 * t),
      base + b.h * (0.035 + 0.085 * t),
    );
    g.scale(1.7, 0.72);
    puff(
      g,
      0,
      0,
      b.h * (0.024 + 0.014 * r()),
      mix(c.shade, "#05070e", 0.25 + 0.4 * t),
      0.86,
    );
    g.restore();
  }
  for (let i = 0; i < 26; i++) {
    const t = i / 26;
    puff(
      g,
      cx + R * (0.1 + 0.72 * t),
      base + b.h * (0.062 - 0.022 * t + 0.01 * r()),
      b.h * (0.024 - 0.012 * t),
      mix(c.shade, "#070a12", 0.3),
      0.7,
    );
  }
}

/** What moves in it: the turning tiers, scud drawn in, rain, and lightning. */
export function stirStorm(h: HudCtx, b: Win, s: Storm, spark: string) {
  const { g, u, sec } = h;
  if (s.kind === "fair") return;
  const c = toneOf(s.alt);
  const { cx, base, r: R } = body(b);
  const top = b.y + b.h * 0.05;
  const ground = b.y + b.h;
  if (s.kind === "supercell") {
    for (let k = 1; k < 17; k++) {
      const t = k / 16;
      const rx = R * girth(t);
      const ry = b.h * 0.032 + rx * 0.07;
      const y = lerp(top + b.h * 0.05, base, t ** 0.94);
      for (let j = 0; j < 7; j++) {
        // Seen from the south, the near side turns left to right.
        const p = (j * Math.PI * 2) / 7 + k * 0.83 - sec * (0.16 + 0.1 * t);
        const near = Math.sin(p);
        if (near <= 0.08) continue;
        g.save();
        g.translate(cx + Math.cos(p) * rx * 0.96, y + near * ry * 0.5);
        g.rotate(-Math.cos(p) * 0.1);
        g.globalAlpha = 0.2 * near;
        g.fillStyle = j % 2 ? c.lit : "#04060c";
        g.beginPath();
        g.ellipse(0, 0, rx * 0.17 * near + 4 * u, ry * 0.13, 0, 0, 7);
        g.fill();
        g.restore();
      }
    }
    // Scud pulled up into the base from the rain side.
    for (let i = 0; i < 7; i++) {
      const k = (sec * 0.085 + i / 7) % 1;
      const x = cx + R * lerp(1.15, 0.02, k ** 0.8);
      const y = lerp(ground - b.h * 0.05, base + b.h * 0.05, k ** 1.3);
      puff(
        g,
        x,
        y,
        b.h * 0.02 * (1.2 - 0.5 * k),
        mix(c.mid, c.shade, 0.5),
        0.5 * Math.sin(Math.PI * k),
      );
    }
  }
  const wide = s.kind === "line";
  const heavy = s.kind === "pulse" ? 0.4 : s.flavor === "LP" ? 0.25 : 0.6;
  rain(
    h,
    {
      x: wide ? 0 : cx + R * (s.flavor === "HP" ? -0.2 : 0.3),
      y: base,
      w: wide ? h.w : R * (s.kind === "pulse" ? 0.5 : 1.75),
      h: ground - base,
    },
    heavy,
    { seed: 21, n: wide ? 150 : 90, color: "#c4d6e6" },
  );
  const late = clamp((-s.alt - 3) / 8);
  if (late > 0)
    for (const [dx, y, k] of [
      [-0.2, 0.36, 0.9],
      [0.28, 0.62, 1.7],
      [1.1, 0.5, 1.2],
    ])
      glow(
        g,
        cx + R * dx,
        lerp(top, base, y),
        R * 0.95,
        spark,
        late * (0.13 + 0.09 * Math.sin(sec * k * 2.1 + dx * 9)),
      );
  // Lightning: a glow inside the cloud first, then now and then a stroke to the ground.
  const beat = s.alt < -4 ? 2 : 2.9;
  const n = Math.floor(sec / beat);
  const age = sec - n * beat;
  const r = rng(n * 7 + s.seed);
  const lx = cx + (r() - 0.35) * R * 1.3;
  const ly = lerp(top + b.h * 0.2, base - b.h * 0.08, r());
  if (age < 0.62) {
    const f =
      Math.max(0, 1 - age / 0.62) * (age > 0.12 && age < 0.2 ? 0.25 : 1);
    glow(g, lx, ly, R * 0.75, spark, 0.55 * f);
    glow(g, lx, ly, R * 0.26, "#ffffff", 0.5 * f);
  }
  const x1 = cx + R * (0.5 + 1.05 * r());
  if (n % 2 === 0)
    bolt(
      h,
      [x1, base - b.h * 0.02],
      [x1 - R * 0.14 * r(), ground - b.h * 0.012],
      age - 0.16,
      {
        seed: n * 13 + 5,
        color: spark,
        width: 3.2,
        life: 0.95,
      },
    );
}
