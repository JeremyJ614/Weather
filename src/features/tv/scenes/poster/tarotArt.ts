import type { CardId, Day } from "@/lib/tv/tarot";
import { rnd, type G } from "./kit";

/**
 * The gold line art of the Weather Tarot, drawn by hand in code (upgrade 12.2). Each picture fills
 * a window `w` by `h` around its middle; the week's own numbers are worked into some of them.
 */
type Win = { x: number; y: number; w: number; h: number };
const PALE = "#fff0c2";
const MID = "#e9bf66";
const DEEP = "#8f6120";
/** The sky behind each card, top to bottom. */
export const SKY: Record<CardId, [string, string, string]> = {
  sun: ["#0d4d63", "#0b2f4d", "#08172c"],
  moon: ["#1a1b4b", "#131a3c", "#070b1c"],
  star: ["#0a1c46", "#0f2f62", "#071228"],
  tower: ["#2c0f2e", "#1d0f2a", "#0b0713"],
  chariot: ["#0b3a44", "#0c2838", "#061019"],
  hermit: ["#1c2740", "#152038", "#080d1a"],
  temperance: ["#13404b", "#14304e", "#091527"],
  wheel: ["#2a1648", "#1a1440", "#0a0a1f"],
  empress: ["#0f3d2c", "#0b2c2c", "#061516"],
  strength: ["#5a1a12", "#3b1120", "#13070f"],
  priestess: ["#1b2a5a", "#142248", "#081022"],
};
const TAU = Math.PI * 2;

function pen(q: G, w: Win) {
  const f = q.createLinearGradient(w.x, w.y, w.x + w.w, w.y + w.h);
  f.addColorStop(0, PALE);
  f.addColorStop(0.35, MID);
  f.addColorStop(0.55, "#c08a37");
  f.addColorStop(0.75, MID);
  f.addColorStop(1, PALE);
  q.strokeStyle = f;
  q.fillStyle = f;
  q.lineCap = "round";
  q.lineJoin = "round";
}
const ring = (q: G, x: number, y: number, r: number, w = 2) => {
  q.lineWidth = w;
  q.beginPath();
  q.arc(x, y, r, 0, TAU);
  q.stroke();
};
const cut = (q: G, pts: number[], w = 2) => {
  q.lineWidth = w;
  q.beginPath();
  for (let i = 0; i < pts.length; i += 2) {
    if (i) q.lineTo(pts[i], pts[i + 1]);
    else q.moveTo(pts[0], pts[1]);
  }
  q.stroke();
};
/** A star whose points are split into a lit and a shaded half, like a cut stone. */
export function gem(
  q: G,
  x: number,
  y: number,
  r: number,
  n = 8,
  inner = 0.34,
  turn = 0,
  short = 0.62,
) {
  q.save();
  q.translate(x, y);
  q.rotate(turn);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU - Math.PI / 2;
    const R = r * (n === 8 && i % 2 ? short : 1);
    const b = TAU / n / 2;
    for (const side of [-1, 1]) {
      q.beginPath();
      q.moveTo(0, 0);
      q.lineTo(
        Math.cos(a + side * b) * r * inner,
        Math.sin(a + side * b) * r * inner,
      );
      q.lineTo(Math.cos(a) * R, Math.sin(a) * R);
      q.closePath();
      q.fillStyle = side < 0 ? PALE : "#b37c2b";
      q.fill();
    }
  }
  q.restore();
}
/** An engraved face: half closed eyes, a long nose, quiet lips. */
function visage(q: G, x: number, y: number, r: number) {
  q.save();
  q.strokeStyle = "#5a390c";
  q.fillStyle = "#5a390c";
  const w = Math.max(1.4, r * 0.035);
  for (const s of [-1, 1]) {
    const ex = x + s * r * 0.36;
    const ey = y - r * 0.1;
    q.lineWidth = w * 1.2;
    q.beginPath();
    q.ellipse(ex, ey, r * 0.19, r * 0.1, 0, Math.PI, TAU);
    q.stroke();
    q.beginPath();
    q.ellipse(ex, ey, r * 0.19, r * 0.075, 0, 0, Math.PI);
    q.stroke();
    q.beginPath();
    q.arc(ex, ey - r * 0.005, r * 0.062, 0, TAU);
    q.fill();
    q.lineWidth = w;
    q.beginPath();
    q.moveTo(x + s * r * 0.62, ey - r * 0.16);
    q.quadraticCurveTo(
      x + s * r * 0.34,
      ey - r * 0.36,
      x + s * r * 0.1,
      ey - r * 0.12,
    );
    q.quadraticCurveTo(
      x + s * r * 0.05,
      y + r * 0.16,
      x + s * r * 0.13,
      y + r * 0.27,
    );
    q.stroke();
    // Hatching on the cheek.
    for (let i = 0; i < 5; i++) {
      q.lineWidth = w * 0.6;
      q.beginPath();
      q.moveTo(x + s * r * (0.44 + i * 0.075), y + r * (0.16 + i * 0.015));
      q.lineTo(x + s * r * (0.36 + i * 0.075), y + r * (0.36 - i * 0.012));
      q.stroke();
    }
  }
  q.lineWidth = w;
  q.beginPath();
  q.moveTo(x - r * 0.13, y + r * 0.27);
  q.quadraticCurveTo(x, y + r * 0.36, x + r * 0.13, y + r * 0.27);
  q.stroke();
  q.lineWidth = w * 1.3;
  q.beginPath();
  q.moveTo(x - r * 0.26, y + r * 0.5);
  q.quadraticCurveTo(x - r * 0.08, y + r * 0.43, x, y + r * 0.48);
  q.quadraticCurveTo(x + r * 0.08, y + r * 0.43, x + r * 0.26, y + r * 0.5);
  q.quadraticCurveTo(x, y + r * 0.66, x - r * 0.26, y + r * 0.5);
  q.moveTo(x - r * 0.26, y + r * 0.5);
  q.quadraticCurveTo(x, y + r * 0.55, x + r * 0.26, y + r * 0.5);
  q.stroke();
  q.restore();
}
function disc(q: G, x: number, y: number, r: number) {
  const f = q.createRadialGradient(x - r * 0.3, y - r * 0.35, r * 0.1, x, y, r);
  f.addColorStop(0, "#fff6d8");
  f.addColorStop(0.6, "#efc873");
  f.addColorStop(1, "#c08530");
  q.save();
  q.fillStyle = f;
  q.beginPath();
  q.arc(x, y, r, 0, TAU);
  q.fill();
  q.strokeStyle = DEEP;
  q.lineWidth = r * 0.03;
  q.beginPath();
  q.arc(x, y, r * 0.93, 0, TAU);
  q.stroke();
  q.restore();
}
/** Straight and wavy rays by turns. */
function rays(
  q: G,
  x: number,
  y: number,
  r0: number,
  r1: number,
  n: number,
  flame = false,
) {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU - Math.PI / 2;
    const b = (TAU / n) * 0.4;
    q.save();
    q.translate(x, y);
    q.rotate(a);
    const wavy = flame || i % 2 === 1;
    const R = r0 + (r1 - r0) * (wavy ? (flame && i % 2 ? 0.74 : 0.9) : 1);
    const hw = Math.tan(b) * r0;
    q.beginPath();
    if (wavy) {
      const d = R - r0;
      q.moveTo(r0, -hw);
      q.bezierCurveTo(
        r0 + d * 0.3,
        -hw * 2.1,
        r0 + d * 0.52,
        hw * 0.5,
        R,
        -hw * 0.2,
      );
      q.bezierCurveTo(r0 + d * 0.6, hw * 2, r0 + d * 0.32, -hw * 0.1, r0, hw);
    } else {
      q.moveTo(r0, -hw);
      q.lineTo(R, 0);
      q.lineTo(r0, hw);
    }
    q.closePath();
    const f = q.createLinearGradient(r0, 0, R, 0);
    f.addColorStop(0, "#c98f36");
    f.addColorStop(1, PALE);
    q.fillStyle = f;
    q.fill();
    q.lineWidth = 1.2;
    q.strokeStyle = "rgba(90,57,12,.75)";
    q.stroke();
    q.beginPath();
    q.moveTo(r0 + 3, 0);
    q.lineTo(r0 + (R - r0) * (wavy ? 0.4 : 0.72), 0);
    q.stroke();
    q.restore();
  }
}
/** A cloud of round billows with a second line inside. */
export function cloud(
  q: G,
  x: number,
  y: number,
  s: number,
  fill = "rgba(9,14,30,.86)",
) {
  const P = [
    [-1, 0.28, 0.34],
    [-0.55, -0.12, 0.42],
    [0.05, -0.32, 0.5],
    [0.62, -0.06, 0.4],
    [1.02, 0.26, 0.32],
  ];
  q.save();
  q.beginPath();
  for (const [a, b, r] of P) {
    q.moveTo(x + a * s + r * s, y + b * s);
    q.arc(x + a * s, y + b * s, r * s, 0, TAU);
  }
  q.rect(x - s, y + 0.1 * s, s * 2, s * 0.5);
  q.lineWidth = 6;
  q.stroke();
  q.fillStyle = fill;
  q.fill();
  q.restore();
  q.lineWidth = 1.6;
  for (const [a, b, r] of P) {
    q.beginPath();
    q.arc(x + a * s, y + b * s, r * s * 0.7, Math.PI * 1.05, Math.PI * 1.8);
    q.stroke();
  }
}
function flake(q: G, x: number, y: number, r: number, w = 2) {
  q.lineWidth = w;
  for (let i = 0; i < 6; i++) {
    q.save();
    q.translate(x, y);
    q.rotate((i / 6) * TAU);
    q.beginPath();
    q.moveTo(0, 0);
    q.lineTo(0, -r);
    for (const k of [0.42, 0.66, 0.86]) {
      const l = r * (0.36 - k * 0.24);
      q.moveTo(-l, -r * k - l * 0.8);
      q.lineTo(0, -r * k);
      q.lineTo(l, -r * k - l * 0.8);
    }
    q.stroke();
    q.restore();
  }
}
const drop = (q: G, x: number, y: number, s: number) => {
  q.beginPath();
  q.moveTo(x, y - s);
  q.bezierCurveTo(x + s * 0.9, y + s * 0.3, x + s * 0.5, y + s, x, y + s);
  q.bezierCurveTo(x - s * 0.5, y + s, x - s * 0.9, y + s * 0.3, x, y - s);
  q.fill();
};
/** Rows of small waves. */
function sea(q: G, w: Win, y: number, rows: number) {
  for (let j = 0; j < rows; j++) {
    const yy = y + j * 17;
    const s = 26 + j * 4;
    q.lineWidth = 1.6 + j * 0.12;
    q.beginPath();
    for (let x = w.x - (j % 2) * s * 0.5; x < w.x + w.w + s; x += s) {
      q.moveTo(x, yy);
      q.quadraticCurveTo(x + s * 0.5, yy - 11, x + s, yy);
    }
    q.stroke();
  }
}
/** A range of peaks with snow and hatching on the shaded side. */
function peaks(
  q: G,
  w: Win,
  base: number,
  tops: [number, number][],
  fill: string,
) {
  for (const [k, h] of tops) {
    const x = w.x + w.w * k;
    const y = base - h;
    const half = h * 0.72;
    q.save();
    q.beginPath();
    q.moveTo(x - half, base);
    q.lineTo(x, y);
    q.lineTo(x + half, base);
    q.closePath();
    q.save();
    q.fillStyle = fill;
    q.fill();
    q.restore();
    q.lineWidth = 3;
    q.stroke();
    q.clip();
    q.lineWidth = 1.3;
    for (let i = 0; i < 15; i++)
      cut(
        q,
        [
          x + i * (half / 14),
          y + i * (h / 14),
          x + i * (half / 14) - half * 0.26,
          base,
        ],
        1.2,
      );
    // The snow line.
    q.beginPath();
    q.moveTo(x - half * 0.36, y + h * 0.36);
    for (let i = 0; i <= 6; i++)
      q.lineTo(
        x - half * 0.36 + (half * 0.72 * i) / 6,
        y + h * (i % 2 ? 0.44 : 0.32),
      );
    q.lineTo(x, y);
    q.closePath();
    q.save();
    q.fillStyle = "rgba(255,246,216,.92)";
    q.fill();
    q.restore();
    q.restore();
  }
}
const stars = (q: G, w: Win, n: number, seed: number, low = 0.62) => {
  const r = rnd(seed);
  for (let i = 0; i < n; i++) {
    const x = w.x + 14 + r() * (w.w - 28);
    const y = w.y + 14 + r() * (w.h * low - 14);
    const s = 1 + r() * 2.2;
    if (r() < 0.16) gem(q, x, y, s * 4.4, 4, 0.22);
    else {
      q.beginPath();
      q.arc(x, y, s, 0, TAU);
      q.fill();
    }
  }
};
function wheat(q: G, x: number, y: number, h: number, lean: number) {
  q.lineWidth = 2;
  q.beginPath();
  q.moveTo(x, y);
  q.quadraticCurveTo(x + lean * 0.3, y - h * 0.6, x + lean, y - h);
  q.stroke();
  for (let i = 0; i < 8; i++) {
    const k = 0.62 + (i / 8) * 0.4;
    const px = x + lean * k * k;
    const py = y - h * k;
    for (const s of [-1, 1]) {
      q.save();
      q.translate(px, py);
      q.rotate(s * 0.62 + lean * 0.004);
      q.beginPath();
      q.ellipse(0, -h * 0.045, h * 0.018, h * 0.05, 0, 0, TAU);
      q.fill();
      q.restore();
    }
  }
}
function swirl(q: G, x: number, y: number, l: number, r: number, w: number) {
  q.lineWidth = w;
  q.beginPath();
  q.moveTo(x, y);
  q.lineTo(x + l, y);
  for (let a = 0; a < TAU * 1.45; a += 0.16) {
    const k = r * (1 - a / (TAU * 1.7));
    q.lineTo(x + l + Math.sin(a) * k, y - r + Math.cos(a) * k + (r - k) * 0.2);
  }
  q.stroke();
}

const ART: Record<
  CardId,
  (
    q: G,
    w: Win,
    cx: number,
    cy: number,
    s: number,
    days: Day[],
    f: (n: number) => string,
  ) => void
> = {
  sun(q, w, cx, cy, s) {
    const y = cy - w.h * 0.1;
    rays(q, cx, y, s * 0.2, s * 0.46, 24);
    disc(q, cx, y, s * 0.215);
    visage(q, cx, y, s * 0.2);
    const b = w.y + w.h;
    for (let i = 0; i < 9; i++) {
      q.lineWidth = 1.8;
      q.beginPath();
      q.ellipse(
        cx + (i % 2 ? 1 : -1) * w.w * 0.3,
        b + 24,
        w.w * (0.36 + i * 0.06),
        34 + i * 13,
        0,
        Math.PI,
        TAU,
      );
      q.stroke();
    }
    for (const k of [-0.4, -0.27, 0.27, 0.4]) {
      const x = cx + w.w * k;
      const yy = b - (Math.abs(k) > 0.3 ? 92 : 62);
      cut(q, [x, b, x, yy], 3);
      rays(q, x, yy, 13, 27, 14);
      ring(q, x, yy, 13, 3);
    }
  },
  moon(q, w, cx, cy, s) {
    const y = cy - w.h * 0.18;
    rays(q, cx, y, s * 0.215, s * 0.33, 32);
    disc(q, cx, y, s * 0.22);
    visage(q, cx - s * 0.03, y, s * 0.18);
    q.save();
    q.beginPath();
    q.arc(cx, y, s * 0.205, 0, TAU);
    q.clip();
    q.beginPath();
    q.arc(cx + s * 0.16, y - s * 0.03, s * 0.2, 0, TAU);
    q.fillStyle = "rgba(20,24,66,.62)";
    q.fill();
    q.restore();
    for (const [a, b] of [
      [-0.3, 0.13],
      [-0.18, 0.2],
      [0, 0.24],
      [0.18, 0.2],
      [0.3, 0.13],
    ])
      drop(q, cx + w.w * a, y + s * 0.2 + w.h * b * 0.62, 8);
    const base = w.y + w.h - 64;
    for (const k of [-1, 1]) {
      const x = cx + k * w.w * 0.36;
      const tw = w.w * 0.13;
      const th = w.h * 0.33;
      q.save();
      q.fillStyle = "rgba(8,11,30,.9)";
      q.fillRect(x - tw / 2, base - th, tw, th);
      q.restore();
      q.lineWidth = 3;
      q.strokeRect(x - tw / 2, base - th, tw, th);
      for (let i = 0; i < 3; i++)
        q.strokeRect(
          x - tw / 2 - 4 + i * (tw / 2.6),
          base - th - 15,
          tw / 3.4,
          15,
        );
      for (let r = 1; r < 9; r++)
        cut(
          q,
          [x - tw / 2, base - (th * r) / 9, x + tw / 2, base - (th * r) / 9],
          1,
        );
      q.fillRect(x - 7, base - th * 0.76, 14, 28);
    }
    q.lineWidth = 2.4;
    q.beginPath();
    q.moveTo(cx - 46, w.y + w.h);
    q.bezierCurveTo(
      cx - 30,
      base - 20,
      cx + 60,
      base - 40,
      cx + 4,
      base - w.h * 0.18,
    );
    q.moveTo(cx + 46, w.y + w.h);
    q.bezierCurveTo(
      cx + 50,
      base - 10,
      cx + 96,
      base - 50,
      cx + 12,
      base - w.h * 0.18,
    );
    q.stroke();
    sea(q, w, w.y + w.h - 46, 4);
  },
  star(q, w, cx, cy, s) {
    const y = cy - w.h * 0.14;
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * TAU;
      cut(
        q,
        [
          cx + Math.cos(a) * s * 0.34,
          y + Math.sin(a) * s * 0.34,
          cx + Math.cos(a) * s * (i % 2 ? 0.4 : 0.45),
          y + Math.sin(a) * s * (i % 2 ? 0.4 : 0.45),
        ],
        1.4,
      );
    }
    gem(q, cx, y, s * 0.4, 8, 0.26);
    ring(q, cx, y, s * 0.06, 3);
    for (const [a, b, r] of [
      [-0.37, -0.32, 0.075],
      [0.37, -0.32, 0.075],
      [-0.4, 0.02, 0.055],
      [0.4, 0.02, 0.055],
      [-0.28, 0.19, 0.065],
      [0.28, 0.19, 0.065],
      [0, -0.42, 0.05],
    ])
      gem(q, cx + w.w * a, y + w.h * b * 0.72, s * r, 8, 0.3);
    const b = w.y + w.h;
    for (const k of [-1, 1]) {
      // Two jugs pour starlight into the pool.
      const x = cx + k * w.w * 0.27;
      const yy = b - w.h * 0.19;
      q.save();
      q.translate(x, yy);
      q.rotate(k * -0.9);
      q.lineWidth = 3;
      q.beginPath();
      q.ellipse(0, 0, 17, 25, 0, 0, TAU);
      q.moveTo(-8, 24);
      q.lineTo(-11, 40);
      q.lineTo(11, 40);
      q.lineTo(8, 24);
      q.stroke();
      q.restore();
      for (let i = 0; i < 5; i++) {
        q.lineWidth = 1.7;
        q.beginPath();
        q.moveTo(x - k * 30, yy + 20 + i * 2);
        q.quadraticCurveTo(
          x - k * (54 + i * 6),
          yy + 34,
          x - k * (56 + i * 8),
          b - 40,
        );
        q.stroke();
      }
    }
    sea(q, w, b - 54, 5);
  },
  tower(q, w, cx, cy, s) {
    const b = w.y + w.h;
    const tw = w.w * 0.27;
    const top = w.y + w.h * 0.33;
    peaks(
      q,
      w,
      b,
      [
        [0.16, w.h * 0.17],
        [0.86, w.h * 0.2],
      ],
      "rgba(16,8,22,.95)",
    );
    q.save();
    const f = q.createLinearGradient(cx - tw / 2, 0, cx + tw / 2, 0);
    f.addColorStop(0, "#3a2233");
    f.addColorStop(1, "#150a17");
    q.fillStyle = f;
    q.beginPath();
    q.moveTo(cx - tw / 2, top);
    q.lineTo(cx + tw / 2, top);
    q.lineTo(cx + tw * 0.62, b);
    q.lineTo(cx - tw * 0.62, b);
    q.fill();
    q.restore();
    cut(q, [cx - tw / 2, top, cx - tw * 0.62, b], 3.4);
    cut(q, [cx + tw / 2, top, cx + tw * 0.62, b], 3.4);
    for (let j = 0; j < 17; j++) {
      const y = top + ((b - top) * j) / 17;
      const hw = tw * (0.5 + (0.12 * j) / 17);
      cut(q, [cx - hw, y, cx + hw, y], 1.3);
      for (let i = 0; i < 5; i++) {
        const x = cx - hw + ((i + (j % 2 ? 0.5 : 0)) * hw * 2) / 5;
        if (x < cx + hw) cut(q, [x, y, x, y + (b - top) / 17], 1.1);
      }
    }
    for (let i = 0; i < 4; i++) {
      q.save();
      q.fillStyle = "#241322";
      q.fillRect(cx - tw * 0.6 + i * tw * 0.33, top - 34, tw * 0.21, 34);
      q.restore();
      q.lineWidth = 3;
      q.strokeRect(cx - tw * 0.6 + i * tw * 0.33, top - 34, tw * 0.21, 34);
    }
    for (const [x, y] of [
      [-0.18, 0.12],
      [0.16, 0.24],
      [-0.12, 0.4],
    ]) {
      const px = cx + tw * x;
      const py = top + (b - top) * y;
      const g = q.createRadialGradient(px, py, 2, px, py, 46);
      g.addColorStop(0, "rgba(255,176,72,.9)");
      g.addColorStop(1, "rgba(255,120,30,0)");
      q.save();
      q.fillStyle = g;
      q.fillRect(px - 46, py - 46, 92, 92);
      q.fillStyle = "#ffe6a8";
      q.beginPath();
      q.arc(px, py - 8, 10, Math.PI, TAU);
      q.rect(px - 10, py - 8, 20, 26);
      q.fill();
      q.restore();
    }
    cloud(q, cx - w.w * 0.27, w.y + w.h * 0.12, s * 0.17, "rgba(20,10,28,.95)");
    cloud(q, cx + w.w * 0.29, w.y + w.h * 0.1, s * 0.18, "rgba(20,10,28,.95)");
    // The bolt.
    const bolt = [
      0.31, 0.12, 0.13, 0.235, 0.215, 0.24, 0.02, 0.335, 0.115, 0.255, 0.035,
      0.25, 0.2, 0.12,
    ];
    q.save();
    q.shadowColor = "#ffe6a0";
    q.shadowBlur = 34;
    q.beginPath();
    for (let i = 0; i < bolt.length; i += 2)
      q.lineTo(cx + w.w * bolt[i], w.y + w.h * (bolt[i + 1] * 1.02));
    q.closePath();
    q.fillStyle = "#fff6d2";
    q.fill();
    q.restore();
    const r = rnd(5);
    for (let i = 0; i < 13; i++) {
      const x = cx + (r() - 0.5) * w.w * 0.76;
      const y = top + r() * (b - top) * 0.62;
      if (Math.abs(x - cx) < tw * 0.7) continue;
      q.save();
      q.translate(x, y);
      q.rotate(r() * 3);
      q.lineWidth = 2;
      q.strokeRect(-8, -6, 16, 12);
      q.restore();
    }
    q.save();
    q.globalAlpha = 0.5;
    for (let i = 0; i < 70; i++) {
      const x = w.x + r() * w.w;
      const y = w.y + w.h * 0.2 + r() * w.h * 0.7;
      cut(q, [x, y, x - 8, y + 26], 1.3);
    }
    q.restore();
  },
  chariot(q, w, cx, cy, s) {
    const y = cy + w.h * 0.09;
    const R = s * 0.27;
    // Wings: rows of long feathers.
    for (const k of [-1, 1])
      for (let row = 0; row < 3; row++)
        for (let i = 0; i < 9 - row; i++) {
          const a = -0.98 + i * 0.17 + row * 0.05;
          const l = s * (0.5 - row * 0.12) * (1 - i * 0.045);
          q.save();
          q.translate(cx + k * R * 0.66, y - R * 0.5);
          q.scale(k, 1);
          q.rotate(a);
          q.lineWidth = 2;
          q.beginPath();
          q.moveTo(0, 0);
          q.quadraticCurveTo(l * 0.6, -15, l, 0);
          q.quadraticCurveTo(l * 0.6, 13, 0, 7);
          q.save();
          q.fillStyle = row === 1 ? "#0f3040" : "#0a2230";
          q.fill();
          q.restore();
          q.stroke();
          cut(q, [l * 0.2, 0, l * 0.88, 0], 1);
          q.restore();
        }
    q.save();
    q.fillStyle = "#081a24";
    q.beginPath();
    q.arc(cx, y, R * 1.05, 0, TAU);
    q.fill();
    q.restore();
    ring(q, cx, y, R, 9);
    ring(q, cx, y, R * 0.86, 2.4);
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * TAU;
      q.beginPath();
      q.arc(
        cx + Math.cos(a) * R * 0.93,
        y + Math.sin(a) * R * 0.93,
        2.3,
        0,
        TAU,
      );
      q.save();
      q.fillStyle = "#4c300a";
      q.fill();
      q.restore();
    }
    gem(q, cx, y, R * 0.82, 8, 0.2, 0, 0.92);
    disc(q, cx, y, R * 0.2);
    const top = w.y + w.h * 0.12;
    for (const [dx, dy, l, r, k] of [
      [0, 0, 0.5, 26, 5],
      [0.14, 0.09, 0.54, 20, 3.6],
      [-0.03, 0.17, 0.38, 15, 2.8],
    ])
      swirl(q, w.x + w.w * (0.06 + dx), top + w.h * dy + 20, w.w * l, r, k);
    for (let i = 0; i < 5; i++)
      gem(q, w.x + w.w * (0.14 + i * 0.18), w.y + w.h * 0.045, 11, 4, 0.24);
    const b = w.y + w.h;
    for (let i = 0; i < 7; i++)
      swirl(
        q,
        w.x + ((i * 0.37) % 0.8) * w.w,
        b - 14 - i * 13,
        w.w * 0.18,
        9,
        1.9,
      );
  },
  hermit(q, w, cx, cy, s) {
    const b = w.y + w.h;
    stars(q, w, 40, 9, 0.5);
    peaks(
      q,
      w,
      b,
      [
        [0.2, w.h * 0.36],
        [0.82, w.h * 0.4],
      ],
      "#111a30",
    );
    peaks(q, w, b, [[0.5, w.h * 0.3]], "#0c1426");
    const y = cy - w.h * 0.12;
    const g = q.createRadialGradient(cx, y, 6, cx, y, s * 0.48);
    g.addColorStop(0, "rgba(255,226,150,.72)");
    g.addColorStop(1, "rgba(255,206,110,0)");
    q.save();
    q.fillStyle = g;
    q.fillRect(cx - s * 0.5, y - s * 0.5, s, s);
    q.restore();
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * TAU;
      cut(
        q,
        [
          cx + Math.cos(a) * s * 0.25,
          y + Math.sin(a) * s * 0.25,
          cx + Math.cos(a) * s * (i % 2 ? 0.32 : 0.4),
          y + Math.sin(a) * s * (i % 2 ? 0.32 : 0.4),
        ],
        1.7,
      );
    }
    const lw = s * 0.13;
    const lh = s * 0.19;
    q.save();
    q.fillStyle = "rgba(20,20,34,.94)";
    q.beginPath();
    q.moveTo(cx - lw * 0.8, y - lh * 0.72);
    q.lineTo(cx + lw * 0.8, y - lh * 0.72);
    q.lineTo(cx + lw, y + lh * 0.8);
    q.lineTo(cx - lw, y + lh * 0.8);
    q.closePath();
    q.fill();
    q.restore();
    q.lineWidth = 5;
    q.stroke();
    cut(
      q,
      [
        cx - lw * 1.05,
        y - lh * 0.72,
        cx,
        y - lh * 1.28,
        cx + lw * 1.05,
        y - lh * 0.72,
        cx - lw * 1.05,
        y - lh * 0.72,
      ],
      5,
    );
    cut(
      q,
      [
        cx - lw * 1.14,
        y + lh * 0.8,
        cx + lw * 1.14,
        y + lh * 0.8,
        cx + lw * 0.9,
        y + lh * 1.02,
        cx - lw * 0.9,
        y + lh * 1.02,
        cx - lw * 1.14,
        y + lh * 0.8,
      ],
      4,
    );
    ring(q, cx, y - lh * 1.42, 13, 4);
    cut(q, [cx - lw * 0.27, y - lh * 0.72, cx - lw * 0.33, y + lh * 0.8], 1.6);
    cut(q, [cx + lw * 0.27, y - lh * 0.72, cx + lw * 0.33, y + lh * 0.8], 1.6);
    gem(q, cx, y + 4, lw * 0.82, 6, 0.5);
    const r = rnd(4);
    for (let i = 0; i < 15; i++)
      flake(q, w.x + r() * w.w, w.y + r() * w.h * 0.72, 6 + r() * 8, 1.3);
  },
  temperance(q, w, cx, cy, s) {
    const y0 = w.y + w.h * 0.18;
    rays(q, cx, y0, s * 0.11, s * 0.24, 20);
    disc(q, cx, y0, s * 0.12);
    visage(q, cx, y0, s * 0.105);
    cloud(q, cx - w.w * 0.31, y0 + s * 0.05, s * 0.1, "#103448");
    cloud(q, cx + w.w * 0.31, y0 + s * 0.05, s * 0.1, "#103448");
    const cup = (x: number, y: number, turn: number) => {
      q.save();
      q.translate(x, y);
      q.rotate(turn);
      const k = s * 0.1;
      q.beginPath();
      q.moveTo(-k, -k);
      q.bezierCurveTo(-k, k * 0.5, -k * 0.3, k * 0.7, -k * 0.16, k * 0.85);
      q.lineTo(-k * 0.16, k * 1.5);
      q.lineTo(-k * 0.6, k * 1.74);
      q.lineTo(k * 0.6, k * 1.74);
      q.lineTo(k * 0.16, k * 1.5);
      q.lineTo(k * 0.16, k * 0.85);
      q.bezierCurveTo(k * 0.3, k * 0.7, k, k * 0.5, k, -k);
      q.closePath();
      q.save();
      q.fillStyle = "#0f2740";
      q.fill();
      q.restore();
      q.lineWidth = 4;
      q.stroke();
      q.lineWidth = 3;
      q.beginPath();
      q.ellipse(0, -k, k, k * 0.22, 0, 0, TAU);
      q.stroke();
      gem(q, 0, -k * 0.2, k * 0.36, 8, 0.36);
      for (let i = 0; i < 3; i++)
        cut(
          q,
          [
            -k * 0.5,
            k * (0.98 + i * 0.16) + k * 0.5,
            k * 0.5,
            k * (0.98 + i * 0.16) + k * 0.5,
          ],
          1,
        );
      q.restore();
    };
    const ax = cx - w.w * 0.24;
    const ay = cy - w.h * 0.02;
    const bx = cx + w.w * 0.2;
    const by = cy + w.h * 0.21;
    for (let i = 0; i < 7; i++) {
      q.lineWidth = i % 2 ? 1.7 : 3;
      q.beginPath();
      q.moveTo(ax + s * 0.12 + i * 2, ay - s * 0.02 + i * 3);
      q.bezierCurveTo(
        cx + 10 + i * 5,
        ay - 34 + i * 7,
        bx - 40 + i * 6,
        ay + 40,
        bx - 18 + i * 6,
        by - s * 0.1,
      );
      q.stroke();
    }
    cup(ax, ay, 0.92);
    cup(bx, by, 0);
    const b = w.y + w.h;
    q.lineWidth = 3;
    q.beginPath();
    q.arc(ax + 12, by + 28, s * 0.075, 0, TAU);
    q.moveTo(ax + 12, by + 28 - s * 0.05);
    q.lineTo(ax + 12 + s * 0.045, by + 28 + s * 0.035);
    q.lineTo(ax + 12 - s * 0.045, by + 28 + s * 0.035);
    q.closePath();
    q.stroke();
    sea(q, w, b - 42, 4);
  },
  wheel(q, w, cx, cy, s, days, f) {
    const R = s * 0.43;
    stars(q, w, 34, 15, 1);
    q.save();
    q.fillStyle = "rgba(18,12,44,.94)";
    q.beginPath();
    q.arc(cx, cy, R, 0, TAU);
    q.fill();
    q.restore();
    ring(q, cx, cy, R, 7);
    ring(q, cx, cy, R * 0.93, 2);
    ring(q, cx, cy, R * 0.66, 3.4);
    ring(q, cx, cy, R * 0.6, 1.6);
    for (let i = 0; i < 84; i++) {
      const a = (i / 84) * TAU;
      cut(
        q,
        [
          cx + Math.cos(a) * R * 0.93,
          cy + Math.sin(a) * R * 0.93,
          cx + Math.cos(a) * R * (i % 6 ? 0.965 : 1),
          cy + Math.sin(a) * R * (i % 6 ? 0.965 : 1),
        ],
        1.4,
      );
    }
    gem(q, cx, cy, R * 0.6, 8, 0.2);
    disc(q, cx, cy, R * 0.15);
    // The seven real highs go round the rim.
    days.slice(0, 7).forEach((d, i) => {
      const a = (i / Math.min(7, days.length)) * TAU - Math.PI / 2;
      const x = cx + Math.cos(a) * R * 0.8;
      const y = cy + Math.sin(a) * R * 0.8;
      const b = a + TAU / 14;
      cut(
        q,
        [
          cx + Math.cos(b) * R * 0.66,
          cy + Math.sin(b) * R * 0.66,
          cx + Math.cos(b) * R * 0.93,
          cy + Math.sin(b) * R * 0.93,
        ],
        2,
      );
      q.save();
      q.textAlign = "center";
      q.font = f(R * 0.155);
      q.fillText(`${d.hi}°`, x, y + R * 0.03);
      q.font = f(R * 0.074);
      q.fillText(d.d.toUpperCase(), x, y + R * 0.12);
      q.restore();
    });
    for (const [a, b] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ])
      cloud(q, cx + a * w.w * 0.35, cy + b * w.h * 0.39, s * 0.1, "#1c1440");
  },
  empress(q, w, cx, cy, s) {
    const y = w.y + w.h * 0.28;
    for (let i = 0; i < 12; i++) {
      const a = Math.PI + (i / 11) * Math.PI;
      gem(
        q,
        cx + Math.cos(a) * s * 0.4,
        y - s * 0.02 + Math.sin(a) * s * 0.29,
        14,
        6,
        0.46,
      );
    }
    cloud(q, cx, y, s * 0.235, "#0e3a36");
    const r = rnd(8);
    for (let i = 0; i < 44; i++)
      drop(
        q,
        cx + (r() - 0.5) * s * 0.66,
        y + s * 0.2 + r() * w.h * 0.3,
        4.5 + r() * 3.5,
      );
    const b = w.y + w.h;
    for (let i = 0; i < 23; i++) {
      const k = i / 22;
      wheat(
        q,
        w.x + w.w * (0.03 + k * 0.94),
        b + 6,
        w.h * (0.25 + 0.1 * Math.sin(k * Math.PI) + r() * 0.06),
        (k - 0.5) * 60 + (r() - 0.5) * 20,
      );
    }
    for (let i = 0; i < 4; i++) {
      q.lineWidth = 2;
      q.beginPath();
      q.ellipse(cx, b + 30, w.w * 0.7, 40 + i * 14, 0, Math.PI, TAU);
      q.stroke();
    }
  },
  strength(q, w, cx, cy, s) {
    const y = cy + w.h * 0.02;
    rays(q, cx, y, s * 0.24, s * 0.47, 20, true);
    rays(q, cx, y, s * 0.215, s * 0.36, 26, true);
    disc(q, cx, y, s * 0.24);
    visage(q, cx, y - s * 0.01, s * 0.215);
    // Whiskers and ears make it a lion.
    q.save();
    q.strokeStyle = "#5a390c";
    q.lineWidth = 2;
    for (const k of [-1, 1])
      for (let i = 0; i < 3; i++) {
        q.beginPath();
        q.moveTo(cx + k * s * 0.05, y + s * (0.075 + i * 0.013));
        q.quadraticCurveTo(
          cx + k * s * 0.13,
          y + s * (0.06 + i * 0.025),
          cx + k * s * 0.2,
          y + s * (0.05 + i * 0.045),
        );
        q.stroke();
      }
    q.fillStyle = "#5a390c";
    q.beginPath();
    q.moveTo(cx - s * 0.036, y + s * 0.046);
    q.lineTo(cx + s * 0.036, y + s * 0.046);
    q.lineTo(cx, y + s * 0.08);
    q.fill();
    q.restore();
    q.lineWidth = 7;
    q.beginPath();
    const iy = w.y + w.h * 0.1;
    for (let i = 0; i <= 60; i++) {
      const a = (i / 60) * TAU;
      const d = 1 + Math.sin(a) ** 2;
      q.lineTo(
        cx + (s * 0.17 * Math.cos(a)) / d,
        iy + (s * 0.17 * Math.sin(a) * Math.cos(a)) / d,
      );
    }
    q.stroke();
    const b = w.y + w.h;
    for (let i = 0; i < 9; i++) {
      q.save();
      q.translate(w.x + (w.w * (i + 0.5)) / 9, b);
      const h = w.h * (0.09 + 0.05 * ((i * 7) % 3));
      q.beginPath();
      q.moveTo(-18, 0);
      q.bezierCurveTo(-26, -h * 0.5, 6, -h * 0.5, 0, -h);
      q.bezierCurveTo(22, -h * 0.5, 22, -h * 0.3, 18, 0);
      q.lineWidth = 2.6;
      q.stroke();
      q.restore();
    }
  },
  priestess(q, w, cx, cy, s) {
    const b = w.y + w.h;
    const top = w.y + w.h * 0.13;
    const pw = w.w * 0.13;
    const px = w.w * 0.36;
    // The veil hangs in folds, woven with crystals.
    q.save();
    q.beginPath();
    q.rect(cx - px, top + 20, px * 2, b - top - 60);
    q.clip();
    for (let i = 0; i < 26; i++) {
      const x = cx - px + (px * 2 * i) / 25;
      q.lineWidth = 1.4;
      q.beginPath();
      q.moveTo(x, top);
      q.quadraticCurveTo(x + Math.sin(i) * 14, cy, x, b);
      q.globalAlpha = 0.5;
      q.stroke();
    }
    q.restore();
    const r = rnd(12);
    for (let i = 0; i < 16; i++) {
      const x = cx + (r() - 0.5) * px * 1.5;
      const y = top + 40 + r() * (b - top - 150);
      if (Math.hypot(x - cx, y - cy) > s * 0.29)
        flake(q, x, y, 10 + r() * 12, 1.7);
    }
    q.save();
    q.fillStyle = "rgba(12,20,48,.9)";
    q.beginPath();
    q.arc(cx, cy - w.h * 0.02, s * 0.255, 0, TAU);
    q.fill();
    q.restore();
    ring(q, cx, cy - w.h * 0.02, s * 0.255, 4);
    ring(q, cx, cy - w.h * 0.02, s * 0.238, 1.4);
    flake(q, cx, cy - w.h * 0.02, s * 0.205, 5);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + Math.PI / 6;
      gem(
        q,
        cx + Math.cos(a) * s * 0.16,
        cy - w.h * 0.02 + Math.sin(a) * s * 0.16,
        9,
        4,
        0.3,
      );
    }
    for (const k of [-1, 1]) {
      const x = cx + k * px;
      q.save();
      q.fillStyle = k < 0 ? "#0b1026" : "#e9d3a0";
      q.fillRect(x - pw / 2, top, pw, b - top);
      q.restore();
      q.lineWidth = 3;
      q.strokeRect(x - pw / 2, top, pw, b - top);
      q.save();
      if (k > 0) q.strokeStyle = "#7a5420";
      for (let i = 1; i < 5; i++)
        cut(
          q,
          [
            x - pw / 2 + (pw * i) / 5,
            top + 12,
            x - pw / 2 + (pw * i) / 5,
            b - 12,
          ],
          1.6,
        );
      q.restore();
      q.lineWidth = 4;
      for (const y of [top - 14, top - 30])
        q.strokeRect(x - pw * 0.66, y, pw * 1.32, 14);
      gem(q, x, top - 52, 18, 8, 0.4);
    }
    q.save();
    q.beginPath();
    q.arc(cx, b - 48, s * 0.1, 0, TAU);
    q.arc(cx, b - 66, s * 0.092, 0, TAU, true);
    q.fill("evenodd");
    q.restore();
  },
};

/** Paints a card's picture into its window. `f` sets the lettering used inside the art. */
export function paintArt(
  q: G,
  id: CardId,
  w: Win,
  days: Day[],
  f: (n: number) => string,
) {
  const [a, b, c] = SKY[id];
  q.save();
  q.beginPath();
  q.rect(w.x, w.y, w.w, w.h);
  q.clip();
  const g = q.createLinearGradient(0, w.y, 0, w.y + w.h);
  g.addColorStop(0, a);
  g.addColorStop(0.55, b);
  g.addColorStop(1, c);
  q.fillStyle = g;
  q.fillRect(w.x, w.y, w.w, w.h);
  pen(q, w);
  if (id !== "wheel" && id !== "tower" && id !== "hermit")
    stars(q, w, 46, id.length * 7, 0.7);
  ART[id](
    q,
    w,
    w.x + w.w / 2,
    w.y + w.h / 2,
    Math.min(w.w, w.h * 0.86),
    days,
    f,
  );
  q.restore();
}
