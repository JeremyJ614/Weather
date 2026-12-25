import {
  alive,
  arc,
  clamp,
  curve,
  dot,
  fade,
  frac,
  glow,
  ink,
  lit,
  LOOP,
  mix,
  part,
  ramp,
  TAU,
  wave,
  type P,
  type Pen,
} from "./brush";

/** What lights a cloud: the sun or the moon behind it. */
export type Light = { x: number; y: number; color: string };

export function sun(
  pen: Pen,
  x: number,
  y: number,
  r: number,
  { hot = false, dim = 1, rays = true } = {},
): Light {
  const { g, t, c, w, fine } = pen;
  const [body, edge] = hot
    ? [mix(c.sun, c.hot, 0.45), c.hot]
    : [c.sun, mix(c.sun, c.hot, 0.5)];
  g.globalAlpha = dim;
  glow(g, x, y, r * (2.5 + 0.18 * wave(t, 2)), edge, 0.5);
  glow(g, x, y, r * 1.6, body, 0.45);
  if (rays) {
    const n = fine ? 12 : 8;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + (t * TAU * 2) / n;
      const long = i % 2 === 0;
      // The light runs around the rays instead of all of them pulsing at once.
      const run = 0.5 + 0.5 * Math.sin(TAU * (t * 2 - (i / n) * 2));
      const from = r * (1.27 + 0.07 * run);
      const to = from + r * (long ? 0.62 : 0.32) * (0.82 + 0.42 * run);
      const bend = 0.035 * Math.sin(i * 2.1);
      const p = [0, 0.1, 0.2, 0.3, 0.45, 0.6, 0.75, 0.9, 1].map((k): P => {
        const q = from + (to - from) * k;
        const b = a + bend * Math.sin(k * Math.PI);
        return [x + Math.cos(b) * q, y + Math.sin(b) * q];
      });
      g.globalAlpha = dim * (0.72 + 0.28 * run);
      lit(g, p, w * (long ? 1.25 : 1), mix(body, edge, 0.75 * (1 - run)), {
        a: 0.18,
        b: 0.82,
        nib: 0,
        tip: 0.05,
      });
    }
  }
  g.globalAlpha = dim;
  const q = g.createRadialGradient(
    x - r * 0.35,
    y - r * 0.4,
    r * 0.05,
    x,
    y,
    r,
  );
  q.addColorStop(0, "#fffbe6");
  q.addColorStop(0.42, body);
  q.addColorStop(1, edge);
  g.fillStyle = q;
  g.globalAlpha = dim * 0.92;
  dot(g, x, y, r * 0.97);
  g.globalAlpha = dim;
  // The outline is one brush turn that overlaps itself.
  const s = t * TAU;
  g.fillStyle = mix(body, "#ffffff", 0.35);
  ink(g, alive(pen, arc(x, y, r, s, s + TAU * 1.09, 64), 3, 0.2), w * 0.72, {
    a: 0.12,
    b: 0.18,
  });
  if (fine) {
    g.fillStyle = fade("#ffffff", 0.75);
    ink(g, arc(x, y, r * 0.68, 3.5, 4.75, 10), w * 0.7);
    g.fillStyle = fade(edge, 0.75);
    ink(g, arc(x, y, r * 0.66, 0.35, 1.5, 10), w * 0.6);
  }
  g.globalAlpha = 1;
  return { x, y, color: body };
}

export function moon(
  pen: Pen,
  x: number,
  y: number,
  r: number,
  dim = 1,
): Light {
  const { g, t, c, w, fine } = pen;
  g.globalAlpha = dim;
  glow(g, x, y, r * (2.4 + 0.14 * wave(t)), c.moon, 0.34);
  if (fine) {
    g.fillStyle = fade(c.moon, 0.2 + 0.08 * wave(t));
    ink(g, arc(x, y, r * 1.55, t * TAU, t * TAU + TAU * 0.8, 40), w * 0.4);
  }
  // Two circles make the crescent: it runs from one crossing to the other.
  const [ox, oy, q] = [x + r * 0.5, y - r * 0.3, r * 0.86];
  const d = Math.hypot(ox - x, oy - y);
  const m = Math.atan2(oy - y, ox - x);
  const h = Math.acos((r * r + d * d - q * q) / (2 * r * d));
  const k = Math.acos((q * q + d * d - r * r) / (2 * q * d));
  const out = arc(x, y, r, m + h, m + TAU - h, 34);
  const inn = arc(ox, oy, q, m + Math.PI + k, m + Math.PI - k, 24);
  g.beginPath();
  out.forEach(([a, b], i) => (i ? g.lineTo(a, b) : g.moveTo(a, b)));
  inn.forEach(([a, b]) => g.lineTo(a, b));
  g.closePath();
  const f = g.createLinearGradient(x - r, y - r * 0.4, x + r * 0.6, y + r);
  f.addColorStop(0, mix(c.moon, "#ffffff", 0.6));
  f.addColorStop(0.55, c.moon);
  f.addColorStop(1, mix(c.moon, c.rain, 0.4));
  g.fillStyle = f;
  g.globalAlpha = dim * 0.9;
  g.fill();
  g.globalAlpha = dim;
  g.fillStyle = "#ffffff";
  ink(g, alive(pen, out, 5, 0.22), w * 0.95, { a: 0.3, b: 0.3 });
  g.fillStyle = fade("#ffffff", 0.75);
  ink(g, alive(pen, inn, 6, 0.2), w * 0.6, { a: 0.4, b: 0.4 });
  if (fine) {
    g.fillStyle = fade(mix(c.moon, c.dark, 0.7), 0.85);
    for (const [a, b, s] of [
      [-0.56, 0.02, 0.15],
      [-0.3, 0.5, 0.12],
      [-0.52, -0.4, 0.09],
      [0.12, 0.72, 0.08],
    ])
      ink(g, arc(x + a * r, y + b * r, s * r, 2.6, 5.6, 8), w * 0.5);
  }
  g.globalAlpha = 1;
  return { x, y, color: c.moon };
}

/** Four-pointed stars that catch the light one after another. */
export function stars(pen: Pen, at: [number, number, number, number][]) {
  const { g, t, c } = pen;
  for (const [x, y, r, off] of at) {
    const k = 0.45 + 0.55 * Math.max(0, wave(t, 1, off)) ** 2;
    const [R, q] = [r * (0.6 + 0.5 * k), r * 0.13];
    if (k > 0.7) glow(g, x, y, r * 2.2, c.moon, 0.5 * (k - 0.6));
    g.fillStyle = fade(mix(c.moon, "#ffffff", k), 0.35 + 0.65 * k);
    g.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + t * 0.0001;
      const d = i % 2 ? q * 1.7 : i % 4 ? R * 0.72 : R;
      const [px, py] = [x + Math.sin(a) * d, y - Math.cos(a) * d];
      if (i) g.lineTo(px, py);
      else g.moveTo(px, py);
    }
    g.closePath();
    g.fill();
  }
}
export function shooting(pen: Pen, x: number, y: number, at = 0.6) {
  const d = frac(pen.t - at) * LOOP;
  if (d > 0.7) return;
  const h = d / 0.7;
  const line: P[] = [
    [x, y],
    [x - 34, y + 21],
  ];
  pen.g.globalAlpha = Math.sin(Math.PI * h);
  lit(pen.g, part(line, h - 0.5, h, 8), pen.w * 0.9, "#ffffff", {
    a: 0.9,
    b: 0.05,
  });
  pen.g.globalAlpha = 1;
}

const LOBES = [
  [-20, -9.5, 10.5],
  [-6.5, -19.5, 15],
  [11.5, -14, 12.5],
  [22.5, -8, 8.5],
];
type CloudLook = {
  dark?: boolean;
  light?: Light | null;
  /** 0 to 1: lightning inside it. */
  flash?: number;
  at?: number;
  /** How much of what is behind it still shows. */
  thin?: number;
  detail?: boolean;
};
/** A cloud drawn lobe by lobe, each a brush turn that hooks into the next, slowly boiling. */
export function cloud(
  pen: Pen,
  x: number,
  y: number,
  k: number,
  {
    dark = false,
    light = null,
    flash = 0,
    at = 0,
    thin = 0.12,
    detail = true,
  }: CloudLook = {},
) {
  const { g, t, c, w, fine } = pen;
  const dx = 1.1 * wave(t, 1, at);
  const L = LOBES.map(([a, b, r], i) => {
    const puff = 1 + 0.035 * wave(t, 1, at + i * 0.29);
    return [
      x + (a + dx) * k,
      y + (b - 0.5 * wave(t, 1, at + i * 0.21)) * k,
      r * puff * k,
    ];
  });
  const [l, r] = [L[0][0] - L[0][2] * 0.7, L[3][0] + L[3][2] * 0.62];
  const body = () => {
    g.beginPath();
    for (const [a, b, q] of L) {
      g.moveTo(a + q, b);
      g.arc(a, b, q, 0, TAU);
    }
    g.rect(l, y - 9 * k, r - l, 9 * k);
  };
  const top = y - 35 * k;
  g.save();
  g.beginPath();
  g.rect(-10, -10, 120, y + 10);
  g.clip();
  g.globalCompositeOperation = "destination-out";
  g.globalAlpha = 1 - thin;
  body();
  g.fill();
  g.globalCompositeOperation = "source-over";
  g.globalAlpha = 1;
  const line = dark ? c.dark : c.cloud;
  const f = g.createLinearGradient(0, top, 0, y);
  f.addColorStop(0, fade(mix(line, "#ffffff", dark ? 0.12 : 0.4), 0.62));
  f.addColorStop(0.5, fade(line, dark ? 0.42 : 0.36));
  f.addColorStop(1, fade(mix(c.dark, "#0a1020", dark ? 0.55 : 0.25), 0.6));
  g.fillStyle = f;
  body();
  g.fill();
  // Each lobe is round: light on top of it, toward whatever lights it.
  for (const [a, b, q] of L) {
    const v = light
      ? Math.atan2(light.y - b, light.x - a)
      : -Math.PI / 2 - 0.45;
    const [hx, hy] = [a + Math.cos(v) * q * 0.5, b + Math.sin(v) * q * 0.5];
    const s = g.createRadialGradient(hx, hy, 0, hx, hy, q * 1.15);
    const tint = light ? mix(light.color, "#ffffff", 0.45) : "#ffffff";
    s.addColorStop(0, fade(tint, dark ? 0.2 : 0.42));
    s.addColorStop(1, fade(tint, 0));
    g.fillStyle = s;
    dot(g, a, b, q);
  }
  if (flash > 0) {
    g.globalCompositeOperation = "lighter";
    body();
    g.clip();
    glow(g, x + 2 * k, y - 3 * k, 38 * k, c.bolt, 0.8 * flash, 0.42);
    glow(g, x - 7 * k, y - 15 * k, 17 * k, "#ffffff", 0.5 * flash);
  }
  g.restore();

  // The outline: what of each circle the others leave free.
  const rim = mix(line, "#ffffff", dark ? 0.15 + 0.75 * flash : 0.45);
  const edge = (a: number, b: number) => {
    if (!light) return rim;
    const near = clamp(1 - Math.hypot(a - light.x, b - light.y) / (52 * k));
    return mix(rim, mix(light.color, "#ffffff", 0.2), near ** 0.7);
  };
  const N = fine ? 72 : 36;
  const lines: { p: P[]; c: string }[] = [];
  L.forEach(([a, b, q], i) => {
    let run: P[] = [];
    const done = () => {
      if (run.length > 3) {
        const mid = run[run.length >> 1];
        lines.push({ p: run, c: edge(mid[0], mid[1]) });
      }
      run = [];
    };
    // Starts low on the left, so a lobe is one turn over its top.
    for (let j = 0; j <= N; j++) {
      const v = Math.PI * 0.62 + (j / N) * TAU;
      const [px, py] = [a + Math.cos(v) * q, b + Math.sin(v) * q];
      const inside =
        (px > l && px < r && py > y - 9 * k) ||
        L.some(
          ([u, z, s], n) => n !== i && Math.hypot(px - u, py - z) < s * 0.93,
        );
      if (inside || py > y - 0.2) done();
      else run.push([px, py]);
    }
    done();
  });
  const weight = w * Math.max(0.72, Math.sqrt(k));
  for (const { p, c: ink1 } of lines)
    lit(g, alive(pen, p, p.length, 0.28), weight, ink1, { a: 0.2, b: 0.26 });
  // The flat base, one long stroke.
  const low = mix(rim, c.dark, dark ? 0.1 : 0.3);
  const base = curve(
    [
      [l + 0.5 * k, y - 0.5 * k],
      [l + (r - l) * 0.3, y + 0.35 * k],
      [l + (r - l) * 0.7, y + 0.25 * k],
      [r - 0.5 * k, y - 0.6 * k],
    ],
    8,
  );
  lit(g, alive(pen, base, 8, 0.2), weight * 0.95, low, {
    a: 0.16,
    b: 0.2,
    nib: 0,
  });
  if (fine && detail) {
    const [a, b, q] = L[1];
    g.fillStyle = fade(rim, 0.55);
    ink(g, alive(pen, arc(a, b, q * 0.6, 3.3, 5.2, 12), 2, 0.2), w * 0.55);
    const [u, z, s] = L[2];
    ink(g, arc(u, z, s * 0.52, 3.5, 5.5, 10), w * 0.5);
    // Two long strokes of shade along the bottom, the way an engraver would.
    g.fillStyle = fade(low, 0.4);
    for (const [from, to, up] of [
      [-21, 3, 4.2],
      [-9, 19, 7.4],
    ])
      ink(
        g,
        curve([
          [x + (from + dx) * k, y - up * k],
          [x + ((from + to) / 2 + dx) * k, y - (up - 0.9) * k],
          [x + (to + dx) * k, y - (up + 0.3) * k],
        ]),
        w * 0.42,
        { a: 0.45, b: 0.45, nib: 0 },
      );
  }
}

/** How bright a strike is, `at` a moment of the loop: a hit, a flicker, and the glow after it. */
export function strike(t: number, at: number) {
  const d = frac(t - at) * LOOP;
  if (d < 0.05) return d / 0.05;
  if (d < 0.11) return 1 - (d - 0.05) * 10;
  if (d < 0.16) return 0.4 + (d - 0.11) * 12;
  return Math.exp(-(d - 0.16) * 5.2);
}
const BOLTS: P[][] = [
  [
    [3, 0],
    [-3.4, 10.4],
    [2.6, 11.6],
    [-5.2, 24.6],
    [-1.4, 25.4],
    [-7.4, 37],
  ],
  [
    [4, 0],
    [0.6, 8.4],
    [6.2, 10.6],
    [0.2, 21.6],
    [4.6, 23.2],
    [1.2, 35],
  ],
];
export function bolt(
  pen: Pen,
  x: number,
  y: number,
  k: number,
  power: number,
  which = 0,
  rest = 0.82,
) {
  const { g, c, w, fine } = pen;
  const p = BOLTS[which].map(([a, b]): P => [x + a * k, y + b * k]);
  // Between strikes the line stays, dimmed, so the icon always says thunder.
  const a = Math.max(rest, power);
  g.globalAlpha = a;
  if (power > 0.05) {
    glow(g, x - 1 * k, y + 18 * k, 26 * k, c.bolt, 0.6 * power);
    g.fillStyle = fade(c.bolt, 0.28 * power);
    ink(g, p, w * 5.5, { a: 0, b: 0.6, nib: 0 });
  }
  g.fillStyle = mix(c.bolt, "#ffffff", 0.15 + 0.6 * power);
  ink(g, p, w * (1.9 + 0.9 * power), { a: 0, b: 0.75, nib: 0.1, tip: 0.05 });
  if (fine) {
    const [m, n] = [p[2], p[3]];
    g.globalAlpha = a * (0.25 + 0.75 * power);
    ink(
      g,
      [
        m,
        [m[0] + 5.4 * k, m[1] + 4.2 * k],
        [m[0] + 5 * k, m[1] + 8 * k],
        [m[0] + 9 * k, m[1] + 12.5 * k],
      ],
      w * 0.8,
      { a: 0, b: 0.8, nib: 0 },
    );
    ink(
      g,
      [n, [n[0] - 4.6 * k, n[1] + 1.4 * k], [n[0] - 6.4 * k, n[1] + 6.4 * k]],
      w * 0.6,
      { a: 0, b: 0.8, nib: 0 },
    );
  }
  g.globalAlpha = 1;
}

/** `[x, when it starts 0-1, 1 near to 0.5 far]` for each drop. */
export type Drop = [number, number, number];
export function rain(
  pen: Pen,
  drops: Drop[],
  {
    top = 60,
    floor = 93,
    lean = 0.2,
    times = 4,
    len = pen.fine ? 15 : 17,
    color = pen.c.rain,
    splash = true,
  } = {},
) {
  const { g, t, w, fine } = pen;
  for (const [x, off, near] of drops) {
    const p = frac(t * times + off);
    const end = floor - (1 - near) * 9;
    const y = top + (end - top) * Math.min(1, p / 0.86) ** 1.4;
    const l = len * near * (0.55 + 0.45 * p);
    const at = x - lean * (y - top);
    if (p < 0.86) {
      g.globalAlpha = ramp(p, 0, 0.16) * (0.35 + 0.65 * near);
      lit(
        g,
        [0, 0.2, 0.4, 0.58, 0.72, 0.82, 0.89, 0.94, 0.98, 1].map((u): P => [
          at + lean * l * (1 - u),
          y - l * (1 - u),
        ]),
        w * (1.05 + 0.6 * near),
        color,
        { a: 0.8, b: 0.2, nib: 0, tip: 0.05 },
      );
    }
    if (!splash || near < 0.7) continue;
    // Where it lands: a ring opens on the ground and one bead jumps out of the middle.
    const q = frac(p - 0.84) / 0.42;
    if (q >= 1) continue;
    const [sx, sy] = [x - lean * (end - top), end];
    g.fillStyle = color;
    for (const [d, a] of fine
      ? [
          [0, 0.9],
          [0.28, 0.6],
        ]
      : [[0, 0.9]]) {
      const o = q - d;
      if (o <= 0) continue;
      g.globalAlpha = (1 - q) * a;
      const rx = 1.2 + 7 * o;
      ink(g, arc(sx, sy, rx, 0, TAU, 24, rx * 0.26), w * 0.5, {
        a: 0,
        b: 0,
        nib: 0,
      });
    }
    if (fine) {
      g.globalAlpha = 1 - q * q;
      dot(g, sx + 1.6 * q, sy - 26 * q * (1 - q), 1.15 * (1 - q * 0.55));
    }
  }
  g.globalAlpha = 1;
}

/** One six-armed flake, turned and tumbling. */
export function flake(
  pen: Pen,
  x: number,
  y: number,
  r: number,
  turn: number,
  tumble = 1,
  color = pen.c.snow,
) {
  const { g, w } = pen;
  const rich = pen.fine && r > 3.4;
  g.save();
  g.translate(x, y);
  g.rotate(turn);
  g.scale(tumble, 1);
  g.fillStyle = color;
  for (let i = 0; i < 6; i++) {
    g.rotate(TAU / 6);
    const thick = w * clamp(r / 7, 0.42, 0.8);
    ink(
      g,
      [
        [0, 0],
        [0, -r * 0.5],
        [0, -r],
      ],
      thick,
      { a: 0, b: 0.4, nib: 0 },
    );
    if (rich)
      for (const s of [-1, 1])
        ink(
          g,
          [
            [0, -r * 0.5],
            [s * r * 0.17, -r * 0.66],
            [s * r * 0.32, -r * 0.82],
          ],
          thick * 0.72,
          { a: 0, b: 0.6, nib: 0 },
        );
  }
  g.restore();
}
/** `[x, when it starts, size]` for each flake. */
export function snow(
  pen: Pen,
  flakes: Drop[],
  { top = 58, floor = 92, times = 1, lean = 0, bank = true } = {},
) {
  const { g, t, c, w, fine } = pen;
  for (const [x, off, r] of flakes) {
    const p = frac(t * times + off);
    const y = top + (floor - top) * p;
    const sway = 3 * Math.sin(TAU * (p * 1.3 + off)) - lean * (y - top);
    g.globalAlpha = ramp(p, 0, 0.14) * (1 - ramp(p, 0.86, 1));
    if (r > 4) glow(g, x + sway, y, r * 1.9, c.ice, 0.3);
    flake(
      pen,
      x + sway,
      y,
      r,
      TAU * (p * 0.4 + off),
      0.55 + 0.45 * Math.abs(Math.cos(TAU * (p * 0.7 + off))),
    );
  }
  g.globalAlpha = 1;
  if (!bank || !fine) return;
  // What has already fallen, with a glint wandering over it.
  const drift = curve([
    [18, floor + 3.4],
    [32, floor + 0.6],
    [49, floor + 1.9],
    [66, floor + 0.3],
    [83, floor + 3.2],
  ]);
  lit(g, drift, w * 0.85, c.snow, { a: 0.35, b: 0.35 });
  const at = drift[Math.floor(frac(t + 0.3) * (drift.length - 1))];
  stars(pen, [[at[0], at[1] - 0.6, 3.2, 0.25 - pen.t]]);
}

/** Ice that falls and bounces: `[x, when, size]`. */
export function stones(
  pen: Pen,
  at: Drop[],
  { top = 60, floor = 92, times = 2, color = pen.c.ice } = {},
) {
  const { g, t, w, fine } = pen;
  for (const [x, off, r] of at) {
    const p = frac(t * times + off);
    const side = off > 0.5 ? 1 : -1;
    let [px, y] = [x, top];
    if (p < 0.42) y = top + (floor - r - top) * (p / 0.42) ** 2;
    else {
      const q = (p - 0.42) / 0.58;
      const [k, high] = q < 0.62 ? [q / 0.62, 13] : [(q - 0.62) / 0.38, 4.5];
      y = floor - r - high * 4 * k * (1 - k);
      px = x + side * 8.5 * q;
    }
    g.globalAlpha = ramp(p, 0, 0.1) * (1 - ramp(p, 0.88, 1));
    if (fine) glow(g, px, y, r * 2.4, color, 0.3);
    const f = g.createRadialGradient(
      px - r * 0.35,
      y - r * 0.4,
      0,
      px,
      y,
      r * 1.05,
    );
    f.addColorStop(0, "#ffffff");
    f.addColorStop(0.5, fade(color, 0.85));
    f.addColorStop(1, fade(mix(color, pen.c.dark, 0.5), 0.8));
    g.fillStyle = f;
    dot(g, px, y, r);
    g.fillStyle = mix(color, "#ffffff", 0.5);
    ink(g, arc(px, y, r, p * 9, p * 9 + TAU * 1.05, 18), w * 0.5, {
      a: 0.2,
      b: 0.3,
    });
    // The knock where it hits.
    const hit = (p - 0.42) / 0.12;
    if (hit > 0 && hit < 1) {
      g.globalAlpha = 1 - hit;
      for (const s of [-1, 1])
        ink(
          g,
          [
            [x + s * (r + 1.5 + 3 * hit), floor - 0.4],
            [x + s * (r + 4.5 + 4 * hit), floor - 2.6],
          ],
          w * 0.6,
          { nib: 0 },
        );
    }
  }
  g.globalAlpha = 1;
}

/** A long soft stroke that ripples as it slides: fog, haze, heat. */
export function veil(
  pen: Pen,
  y: number,
  [from, to]: P,
  {
    color = pen.c.fog,
    a = 0.85,
    amp = 1.5,
    wide = 1,
    at = 0,
    way = 1,
    long = 44,
  } = {},
) {
  const { g, t, w } = pen;
  const slide = 4 * wave(t, 1, at) * way;
  const n = 26;
  const p = Array.from({ length: n + 1 }, (_, i): P => {
    const x = from + ((to - from) * i) / n + slide;
    return [x, y + amp * Math.sin(TAU * (x / long - t * way + at))];
  });
  g.globalAlpha = a;
  lit(g, p, w * wide, color, { a: 0.34, b: 0.42 });
  g.globalAlpha = 1;
}

/** A gust: the brush races along a path and leaves a curl. */
export function gust(
  pen: Pen,
  path: P[],
  {
    at = 0,
    times = 1,
    wide = 1,
    color = pen.c.wind,
    long = 0.62,
    trace = 0.34,
  } = {},
) {
  const { g, t, w } = pen;
  const p = curve(path);
  if (trace) {
    g.globalAlpha = trace;
    g.fillStyle = color;
    ink(g, p, w * wide * 0.7, { a: 0.4, b: 0.1 });
    g.globalAlpha = 1;
  }
  const h = frac(t * times + at) * (1.12 + long);
  const line = part(p, h - long, h, 34);
  if (!line.length) return;
  // It fades as it leaves, so no stub is left at the end of the curl.
  g.globalAlpha = Math.min(1, (Math.min(1, h) - Math.max(0, h - long)) / 0.26);
  lit(g, line, w * wide * 1.15, color, { a: 0.75, b: h > 1 ? 0.05 : 0.14 });
  g.globalAlpha = 1;
}
export function leaf(pen: Pen, path: P[], at: number, color: string) {
  const { g, t, w } = pen;
  const h = frac(t + at);
  const p = curve(path);
  const [[x, y]] = part(p, h, h + 0.02, 1).length
    ? part(p, h, h + 0.02, 1)
    : [p[p.length - 1]];
  g.save();
  g.globalAlpha = ramp(h, 0, 0.1) * (1 - ramp(h, 0.86, 0.98));
  g.translate(x, y - 3 * Math.sin(h * TAU * 2));
  g.rotate(h * TAU * 2.4);
  g.scale(1, 0.35 + 0.65 * Math.abs(Math.cos(h * TAU * 1.7)));
  g.fillStyle = color;
  g.beginPath();
  g.moveTo(-4.6, 0);
  g.quadraticCurveTo(-0.6, -3.6, 4.6, 0);
  g.quadraticCurveTo(-0.6, 3.6, -4.6, 0);
  g.fill();
  g.fillStyle = "#ffffff";
  ink(
    g,
    [
      [-6.6, 0.2],
      [0, 0],
      [4, 0],
    ],
    w * 0.4,
  );
  g.restore();
  g.globalAlpha = 1;
}

/** The funnel: rings that turn faster toward the ground, with the light going around them. */
export function funnel(pen: Pen, x: number, top: number, floor: number) {
  const { g, t, c, w, fine } = pen;
  const n = fine ? 10 : 6;
  const ring = (u: number) => ({
    // It leans, and the lean travels down it.
    x:
      x +
      5 * u * u * wave(t, 1, -u * 0.35) +
      3 * Math.sin(u * 3.4 + 0.6) * u -
      4 * u,
    y: top + (floor - top) * u,
    r: 23 * (1 - u) ** 1.55 + 3.4,
  });
  const sides = (s: 1 | -1) =>
    Array.from({ length: 21 }, (_, i): P => {
      const q = ring(i / 20);
      return [q.x + s * q.r, q.y];
    });
  const [l, r] = [sides(-1), sides(1)];
  g.beginPath();
  l.forEach(([a, b], i) => (i ? g.lineTo(a, b) : g.moveTo(a, b)));
  [...r].reverse().forEach(([a, b]) => g.lineTo(a, b));
  g.closePath();
  const f = g.createLinearGradient(x - 20, 0, x + 22, 0);
  f.addColorStop(0, fade(c.dark, 0.55));
  f.addColorStop(0.42, fade(mix(c.cloud, "#ffffff", 0.3), 0.5));
  f.addColorStop(1, fade(mix(c.dark, "#0a1020", 0.5), 0.75));
  g.fillStyle = f;
  g.fill();
  const bright = mix(c.cloud, "#ffffff", 0.45);
  for (let i = 0; i < n; i++) {
    const u = i / (n - 1);
    const q = ring(u);
    const ry = q.r * 0.24;
    const spin = t * TAU * (2 + Math.round(u * 3)) + i * 1.3;
    // Behind first, faint; then the near side with a bright patch running around it.
    g.fillStyle = fade(c.dark, 0.75);
    ink(g, arc(q.x, q.y, q.r, Math.PI, TAU, 14, ry), w * 0.5);
    lit(
      g,
      alive(pen, arc(q.x, q.y, q.r, 0.02, Math.PI - 0.02, 18, ry), i, 0.25),
      w * (0.95 - 0.25 * u),
      mix(c.cloud, c.dark, 0.35),
      { a: 0.2, b: 0.2 },
    );
    const a = spin % TAU;
    if (a < Math.PI) {
      const from = Math.max(0.05, a - 0.55);
      const to = Math.min(Math.PI - 0.05, a + 0.55);
      lit(g, arc(q.x, q.y, q.r, from, to, 10, ry), w * 1.2, bright, {
        a: 0.4,
        b: 0.4,
      });
    }
  }
  // What it throws around where it touches down.
  const foot = ring(1);
  glow(g, foot.x, floor + 1, 20, c.dust, 0.42);
  for (let i = 0; i < (fine ? 11 : 5); i++) {
    const a = TAU * (t * (i % 2 ? 2 : 1) + i / 11);
    const d = 9 + ((i * 37) % 11);
    const near = 0.5 + 0.5 * Math.sin(a);
    g.globalAlpha = 0.35 + 0.65 * near;
    g.fillStyle = mix(c.dust, "#ffffff", 0.25 * near);
    const up = ((i * 53) % 17) * 0.62;
    dot(
      g,
      foot.x + Math.cos(a) * d,
      floor - up + Math.sin(a) * d * 0.24,
      0.7 + 0.75 * near,
    );
  }
  g.globalAlpha = 1;
  for (const [s, d] of [
    [-1, 0],
    [1, 0.5],
  ]) {
    const k = 0.5 + 0.5 * wave(t, 2, d);
    g.globalAlpha = 0.85;
    lit(
      g,
      curve([
        [foot.x + s * 4, floor + 2],
        [foot.x + s * (12 + 2 * k), floor + 2.6],
        [foot.x + s * (18 + 2 * k), floor - 2.4],
        [foot.x + s * (13.5 + k), floor - 4.4],
      ]),
      w * 0.8,
      c.dust,
      { a: 0.3, b: 0.4 },
    );
  }
  g.globalAlpha = 1;
}

/** One great crystal: arms, side branches, and a glint that runs out along them. */
export function crystal(pen: Pen, x: number, y: number, r: number) {
  const { g, t, c, w, fine } = pen;
  glow(g, x, y, r * (1.35 + 0.08 * wave(t, 2)), c.ice, 0.42);
  const run = frac(t * 2);
  for (let i = 0; i < 6; i++) {
    g.save();
    g.translate(x, y);
    g.rotate((i / 6) * TAU + (t * TAU) / 6);
    const arm: P[] = [
      [0, -r * 0.08],
      [0, -r * 0.4],
      [0, -r * 0.7],
      [0, -r],
    ];
    lit(g, arm, w * 1.05, c.ice, { a: 0, b: 0.35, nib: 0 });
    const forks = fine
      ? [
          [0.34, 0.2],
          [0.56, 0.3],
          [0.78, 0.2],
        ]
      : [[0.6, 0.32]];
    for (const [at, long] of forks)
      for (const s of [-1, 1])
        lit(
          g,
          [
            [0, -r * at],
            [s * r * long * 0.45, -r * (at + long * 0.36)],
            [s * r * long * 0.86, -r * (at + long * 0.68)],
          ],
          w * 0.78,
          mix(c.ice, "#ffffff", 0.35),
          { a: 0, b: 0.55, nib: 0 },
        );
    // Its heart: a hexagon.
    g.fillStyle = mix(c.ice, "#ffffff", 0.5);
    ink(
      g,
      [
        [0, -r * 0.2],
        [r * 0.09, -r * 0.15],
        [r * 0.173, -r * 0.1],
      ],
      w * 0.8,
      { a: 0, b: 0, nib: 0 },
    );
    const k = clamp(run * 1.5 - 0.12);
    if (k < 1) {
      g.globalAlpha = Math.sin(Math.PI * k);
      glow(g, 0, -r * k, r * 0.26, "#ffffff", 0.95);
      g.globalAlpha = 1;
    }
    g.restore();
  }
}

/** Rain that freezes where it lands: a glazed branch and its icicles, a glint sliding along. */
export function glaze(pen: Pen, y: number) {
  const { g, t, c, w, fine } = pen;
  const branch = curve([
    [16, y + 1.4],
    [36, y - 0.6],
    [58, y + 0.9],
    [85, y - 1.2],
  ]);
  lit(g, branch, w * 1.15, c.ice, { a: 0.2, b: 0.2 });
  const at = fine ? [24, 33.5, 43, 52.5, 62.5, 73] : [28, 48, 68];
  at.forEach((x, i) => {
    const l = [6.5, 10.4, 7.6, 11.6, 6.8, 8.8][i];
    g.fillStyle = fade(mix(c.ice, "#ffffff", 0.35), 0.95);
    ink(
      g,
      [
        [x, y - 0.4],
        [x + 0.1, y + l * 0.5],
        [x + 0.2, y + l],
      ],
      w * 1.5,
      { a: 0, b: 1, nib: 0, tip: 0.02 },
    );
  });
  const p = branch[Math.floor(frac(t * 2) * (branch.length - 1))];
  glow(g, p[0], p[1], 7, "#ffffff", 0.85);
}
