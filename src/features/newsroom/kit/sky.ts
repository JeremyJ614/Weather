import { alpha, TAU } from "./pen";

/**
 * The show's weather symbols (Newsroom 9.1): clouds with real light and shade on them, a sun with
 * a slow corona, rain, snow and lightning that move. The heavy painting is done once and kept, so a
 * board can hold a dozen of them and still run smoothly on a phone.
 */
export type Symbol = {
  sky: "sun" | "moon" | null;
  cloud: "none" | "few" | "fair" | "gray" | "dark";
  fall: "rain" | "snow" | "mix" | null;
  /** 0 light, 1 steady, 2 heavy. */
  hard: 0 | 1 | 2;
  bolt: boolean;
  fog: boolean;
  wind: boolean;
};
/** The symbol a forecast's words call for: "Chance Showers", "Mostly Sunny". */
export function symbolOf(short: string, isDay = true): Symbol {
  const s = short.toLowerCase().split(/\bthen\b/)[0];
  const bolt = /thunder|t-storm/.test(s);
  const icy = /freezing|sleet|wintry|\bice\b/.test(s);
  const snow = /snow|flurr|blizzard/.test(s);
  const rain = /rain|shower|drizzle/.test(s) || bolt;
  const fall =
    icy || (snow && rain) ? "mix" : snow ? "snow" : rain ? "rain" : null;
  const maybe = /chance|isolated|scattered|slight|few/.test(s);
  const clear = /sunny|clear|partly/.test(s);
  const cloud = bolt
    ? "dark"
    : fall
      ? maybe && !snow
        ? "fair"
        : "gray"
      : /overcast|(^|[^y] )cloudy|mostly cloudy|^cloudy/.test(s) &&
          !/partly/.test(s)
        ? "gray"
        : /partly|increasing|decreasing/.test(s)
          ? "fair"
          : /mostly (sunny|clear)|few/.test(s)
            ? "few"
            : "none";
  return {
    sky:
      cloud === "none" ||
      cloud === "few" ||
      clear ||
      (maybe && cloud !== "gray")
        ? isDay
          ? "sun"
          : "moon"
        : null,
    cloud,
    fall,
    hard: /heavy/.test(s)
      ? 2
      : /light|drizzle|flurr|slight|isolated/.test(s)
        ? 0
        : 1,
    bolt,
    fog: /fog|haze|smoke|mist/.test(s),
    wind: /windy|breezy|blustery/.test(s) && !fall,
  };
}

const SP = 440;
const art = new Map<string, HTMLCanvasElement>();
function kept(
  name: string,
  paint: (g: CanvasRenderingContext2D, s: number) => void,
) {
  let c = art.get(name);
  if (!c) {
    c = document.createElement("canvas");
    c.width = c.height = SP;
    paint(c.getContext("2d")!, SP);
    art.set(name, c);
  }
  return c;
}

const TONES = {
  fair: ["#ffffff", "#e4eefa", "#a9bfdc", "#6f8bb3"],
  few: ["#ffffff", "#e9f2fc", "#b4c9e4", "#7f9ac0"],
  gray: ["#eef3f8", "#b9c5d3", "#7d8c9f", "#4b5a6e"],
  dark: ["#a9b7ca", "#67778d", "#38465a", "#161f2d"],
} as const;
const PUFFS = [
  [-0.12, -0.05, 0.2],
  [0.1, -0.11, 0.245],
  [-0.3, 0.07, 0.17],
  [0.29, 0.04, 0.185],
  [-0.41, 0.15, 0.115],
  [0.42, 0.15, 0.125],
  [-0.17, 0.11, 0.17],
  [0.2, 0.12, 0.17],
  [0.02, 0.1, 0.19],
] as const;
const cloud = (tone: keyof typeof TONES) =>
  kept(`cloud-${tone}`, (g, s) => {
    const [lit, mid, low, deep] = TONES[tone];
    const at = (v: number) => s * (0.5 + v * 0.94);
    const body = () => {
      g.beginPath();
      for (const [x, y, r] of PUFFS) {
        g.moveTo(at(x) + s * r * 0.94, at(y));
        g.arc(at(x), at(y), s * r * 0.94, 0, TAU);
      }
      g.roundRect(at(-0.525), at(0.08), s * 1.005, s * 0.183, s * 0.09);
    };
    g.save();
    g.shadowColor = "rgba(0,6,18,0.42)";
    g.shadowBlur = s * 0.05;
    g.shadowOffsetY = s * 0.028;
    body();
    g.fillStyle = low;
    g.fill();
    g.restore();
    g.save();
    body();
    g.clip();
    const v = g.createLinearGradient(0, at(-0.36), 0, at(0.27));
    v.addColorStop(0, lit);
    v.addColorStop(0.42, mid);
    v.addColorStop(0.8, low);
    v.addColorStop(1, deep);
    g.fillStyle = v;
    g.fillRect(0, 0, s, s);
    // Each billow has its own light, from the upper left, and its own shade underneath.
    for (const [x, y, r0] of PUFFS) {
      const [cx, cy, r] = [at(x), at(y), s * r0 * 0.94];
      const shade = g.createRadialGradient(
        cx - r * 0.28,
        cy - r * 0.36,
        r * 0.35,
        cx,
        cy,
        r,
      );
      shade.addColorStop(0, alpha(low, 0));
      shade.addColorStop(0.72, alpha(low, 0.1));
      shade.addColorStop(1, alpha(deep, 0.34));
      g.fillStyle = shade;
      g.beginPath();
      g.arc(cx, cy, r, 0, TAU);
      g.fill();
      const l = g.createRadialGradient(
        cx - r * 0.36,
        cy - r * 0.46,
        0,
        cx - r * 0.2,
        cy - r * 0.28,
        r * 0.98,
      );
      l.addColorStop(0, alpha(lit, 0.96));
      l.addColorStop(0.4, alpha(lit, 0.5));
      l.addColorStop(1, alpha(lit, 0));
      g.fillStyle = l;
      g.beginPath();
      g.arc(cx, cy, r, 0, TAU);
      g.fill();
    }
    const under = g.createLinearGradient(0, at(0.02), 0, at(0.27));
    under.addColorStop(0, alpha(deep, 0));
    under.addColorStop(1, alpha(deep, 0.62));
    g.fillStyle = under;
    g.fillRect(0, at(0.02), s, s);
    // Light bounced up from the ground.
    const lift = g.createLinearGradient(0, at(0.2), 0, at(0.27));
    lift.addColorStop(0, "rgba(255,255,255,0)");
    lift.addColorStop(1, "rgba(255,255,255,0.16)");
    g.fillStyle = lift;
    g.fillRect(0, at(0.18), s, s);
    g.restore();
  });

const sun = () =>
  kept("sun", (g, s) => {
    const c = s / 2;
    const glow = g.createRadialGradient(c, c, s * 0.12, c, c, s * 0.5);
    glow.addColorStop(0, "rgba(255,206,84,0.85)");
    glow.addColorStop(0.35, "rgba(255,176,48,0.32)");
    glow.addColorStop(1, "rgba(255,150,30,0)");
    g.fillStyle = glow;
    g.fillRect(0, 0, s, s);
    const r = s * 0.222;
    const d = g.createRadialGradient(
      c - r * 0.34,
      c - r * 0.4,
      r * 0.05,
      c,
      c,
      r,
    );
    d.addColorStop(0, "#fffdf0");
    d.addColorStop(0.32, "#ffeb8f");
    d.addColorStop(0.72, "#ffc938");
    d.addColorStop(1, "#ff9d1c");
    g.fillStyle = d;
    g.beginPath();
    g.arc(c, c, r, 0, TAU);
    g.fill();
    const rim = g.createLinearGradient(c - r, c - r, c + r, c + r);
    rim.addColorStop(0, "rgba(255,255,255,0.95)");
    rim.addColorStop(0.4, "rgba(255,255,255,0.1)");
    rim.addColorStop(1, "rgba(255,120,0,0.55)");
    g.strokeStyle = rim;
    g.lineWidth = s * 0.008;
    g.beginPath();
    g.arc(c, c, r - s * 0.004, 0, TAU);
    g.stroke();
  });
const rays = () =>
  kept("rays", (g, s) => {
    g.translate(s / 2, s / 2);
    for (let i = 0; i < 16; i++) {
      const far = i % 2 ? 0.37 : 0.46;
      const q = g.createLinearGradient(0, -s * 0.24, 0, -s * far);
      q.addColorStop(0, "rgba(255,216,96,0.95)");
      q.addColorStop(1, "rgba(255,186,54,0)");
      g.fillStyle = q;
      g.beginPath();
      const w = s * (i % 2 ? 0.014 : 0.021);
      g.moveTo(-w, -s * 0.25);
      g.quadraticCurveTo(0, -s * 0.262, w, -s * 0.25);
      g.lineTo(w * 0.1, -s * far);
      g.lineTo(-w * 0.1, -s * far);
      g.closePath();
      g.fill();
      g.rotate(TAU / 16);
    }
  });

const CRATERS = [
  [-0.3, -0.28, 0.2],
  [0.24, -0.4, 0.13],
  [0.36, 0.08, 0.22],
  [-0.12, 0.2, 0.26],
  [-0.52, 0.18, 0.12],
  [0.12, 0.56, 0.15],
  [-0.05, -0.62, 0.1],
  [0.58, -0.22, 0.09],
] as const;
/** The moon at a phase: 0 new, 0.25 first quarter, 0.5 full, as seen from the Northern Hemisphere. */
export const moon = (phase: number) => {
  const p = Math.round(phase * 40) / 40;
  return kept(`moon-${p}`, (g, s) => {
    const c = s / 2;
    const r = s * 0.27;
    const full = (1 - Math.cos(p * TAU)) / 2;
    const halo = g.createRadialGradient(c, c, r * 0.8, c, c, s * 0.5);
    halo.addColorStop(0, `rgba(196,214,255,${0.18 + full * 0.34})`);
    halo.addColorStop(1, "rgba(160,190,255,0)");
    g.fillStyle = halo;
    g.fillRect(0, 0, s, s);
    g.save();
    g.beginPath();
    g.arc(c, c, r, 0, TAU);
    g.clip();
    const d = g.createRadialGradient(
      c - r * 0.3,
      c - r * 0.35,
      r * 0.1,
      c,
      c,
      r * 1.05,
    );
    d.addColorStop(0, "#fffef6");
    d.addColorStop(0.6, "#e9e7dc");
    d.addColorStop(1, "#a9aaae");
    g.fillStyle = d;
    g.fillRect(0, 0, s, s);
    for (const [x, y, q] of CRATERS) {
      const [cx, cy, cr] = [c + x * r, c + y * r, q * r];
      const h = g.createRadialGradient(cx, cy, cr * 0.2, cx, cy, cr);
      h.addColorStop(0, "rgba(112,116,132,0.42)");
      h.addColorStop(0.8, "rgba(120,124,140,0.26)");
      h.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = h;
      g.beginPath();
      g.arc(cx, cy, cr, 0, TAU);
      g.fill();
    }
    // The night side: half the disc, and the curve of the terminator.
    const bend = Math.cos(p * TAU);
    const waxing = p <= 0.5;
    g.shadowColor = "rgba(8,12,26,0.9)";
    g.shadowBlur = r * 0.09;
    g.fillStyle = "rgba(8,12,26,0.94)";
    g.beginPath();
    g.arc(c, c, r * 1.02, Math.PI / 2, -Math.PI / 2, !waxing);
    g.ellipse(
      c,
      c,
      Math.max(0.001, Math.abs(bend)) * r * 1.02,
      r * 1.02,
      0,
      -Math.PI / 2,
      Math.PI / 2,
      waxing ? bend < 0 : bend > 0,
    );
    if (full < 0.995) g.fill();
    g.restore();
    g.strokeStyle = "rgba(214,226,255,0.3)";
    g.lineWidth = s * 0.004;
    g.beginPath();
    g.arc(c, c, r, 0, TAU);
    g.stroke();
  });
};
const bolt = () =>
  kept("bolt", (g, s) => {
    const shape = () => {
      g.beginPath();
      for (const [i, [x, y]] of [
        [0.56, 0.06],
        [0.3, 0.52],
        [0.47, 0.52],
        [0.36, 0.94],
        [0.72, 0.4],
        [0.53, 0.4],
        [0.68, 0.06],
      ].entries())
        if (i) g.lineTo(x * s, y * s);
        else g.moveTo(x * s, y * s);
      g.closePath();
    };
    const q = g.createLinearGradient(0, 0, 0, s);
    q.addColorStop(0, "#fffbe0");
    q.addColorStop(0.5, "#ffdf5a");
    q.addColorStop(1, "#ffac1c");
    g.shadowColor = "rgba(255,206,64,0.95)";
    g.shadowBlur = s * 0.09;
    g.fillStyle = q;
    g.lineJoin = "round";
    shape();
    g.fill();
    g.fill();
    g.shadowBlur = 0;
    g.strokeStyle = "rgba(255,255,255,0.8)";
    g.lineWidth = s * 0.012;
    g.stroke();
  });
const flake = () =>
  kept("flake", (g, s) => {
    g.translate(s / 2, s / 2);
    g.strokeStyle = "#ffffff";
    g.lineCap = "round";
    g.shadowColor = "rgba(150,205,255,0.9)";
    g.shadowBlur = s * 0.06;
    for (let i = 0; i < 6; i++) {
      g.lineWidth = s * 0.055;
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(0, -s * 0.4);
      g.stroke();
      g.lineWidth = s * 0.042;
      g.beginPath();
      for (const [y, d] of [
        [0.2, 0.11],
        [0.31, 0.08],
      ]) {
        g.moveTo(-s * d, -s * (y + d * 0.72));
        g.lineTo(0, -s * y);
        g.lineTo(s * d, -s * (y + d * 0.72));
      }
      g.stroke();
      g.rotate(TAU / 6);
    }
  });

const part = (n: number) => n - Math.floor(n);
const some = (i: number) => part(Math.sin(i * 127.1 + 3.7) * 43758.5453);

/** Draws a symbol `s` across, centered on (x, y), `t` seconds in; `k` brings it on, 0 to 1. */
export function drawSymbol(
  g: CanvasRenderingContext2D,
  m: Symbol,
  x: number,
  y: number,
  s: number,
  t: number,
  k = 1,
) {
  if (k <= 0) return;
  g.save();
  g.translate(x, y);
  g.globalAlpha *= Math.min(1, k * 1.6);
  const grow = 0.72 + 0.28 * Math.min(1.06, k * (2.06 - k));
  g.scale(grow * s, grow * s);
  g.imageSmoothingQuality = "high";
  const put = (c: HTMLCanvasElement, cx: number, cy: number, w: number) =>
    g.drawImage(c, cx - w / 2, cy - w / 2, w, w);
  const hasCloud = m.cloud !== "none";
  const falls = !!m.fall;
  const small = m.cloud === "few";
  if (m.sky) {
    const [sx, sy, w] = !hasCloud
      ? [0, 0, 1.32]
      : small
        ? [-0.07, -0.08, 1.12]
        : [0.17, -0.19, 0.92];
    if (m.sky === "sun") {
      g.save();
      g.translate(sx, sy);
      g.rotate(t * 0.12);
      put(rays(), 0, 0, w * (1 + 0.018 * Math.sin(t * 1.7)));
      g.restore();
      put(sun(), sx, sy, w);
    } else {
      put(moon(0.15), sx, sy, w);
      for (let i = 0; i < 5; i++) {
        const a = 0.35 + 0.6 * Math.abs(Math.sin(t * (0.7 + some(i)) + i * 2));
        g.save();
        g.globalAlpha *= a;
        g.fillStyle = "#ffffff";
        const [px, py] = [
          -0.46 + some(i + 20) * 0.3 + (i % 2) * 0.62,
          -0.44 + some(i + 9) * 0.4,
        ];
        g.beginPath();
        g.arc(px, py, 0.008 + some(i + 4) * 0.007, 0, TAU);
        g.fill();
        g.restore();
      }
    }
  }
  const drift = 0.014 * Math.sin(t * 0.7);
  const [cx, cy, cw] = small
    ? [0.17 + drift, 0.19, 0.6]
    : falls
      ? [drift * 0.6, -0.1, 0.98]
      : [(m.sky ? -0.05 : 0) + drift, m.sky ? 0.09 : 0, m.sky ? 0.92 : 1.02];
  if (m.fall) {
    const top = cy + 0.17;
    const n = m.fall === "rain" ? [6, 9, 13][m.hard] : [4, 6, 9][m.hard];
    for (let i = 0; i < n; i++) {
      const wet = m.fall === "rain" || (m.fall === "mix" && i % 2 === 0);
      const fast = wet ? 1.55 : 0.34;
      const q = part(t * fast * (0.9 + some(i) * 0.25) + some(i + 31));
      const px = -0.33 + (0.66 * (i + 0.5)) / n + (some(i + 7) - 0.5) * 0.05;
      const py = top + q * 0.42;
      const a = Math.min(1, q * 5) * Math.min(1, (1 - q) * 4);
      g.save();
      g.globalAlpha *= a;
      if (wet) {
        const len = m.hard === 0 ? 0.075 : 0.12;
        const l = g.createLinearGradient(px + len * 0.25, py - len, px, py);
        l.addColorStop(0, "rgba(120,200,255,0)");
        l.addColorStop(0.6, "#5fbcff");
        l.addColorStop(1, "#e4f6ff");
        g.strokeStyle = l;
        g.lineCap = "round";
        g.lineWidth = 0.022;
        g.beginPath();
        g.moveTo(px + len * 0.25, py - len);
        g.lineTo(px, py);
        g.stroke();
      } else if (m.fall === "mix") {
        const b = g.createRadialGradient(
          px - 0.008,
          py - 0.01,
          0.001,
          px,
          py,
          0.026,
        );
        b.addColorStop(0, "#ffffff");
        b.addColorStop(1, "#ff9fd6");
        g.fillStyle = b;
        g.beginPath();
        g.arc(px, py, 0.024, 0, TAU);
        g.fill();
      } else {
        g.translate(px + 0.035 * Math.sin(t * 1.1 + i * 2.1), py);
        g.rotate(t * 0.5 * (i % 2 ? 1 : -1) + i);
        put(flake(), 0, 0, 0.12 + some(i + 3) * 0.05);
      }
      g.restore();
    }
  }
  let flash = 0;
  if (m.bolt) {
    const q = part(t / 2.7);
    flash =
      q < 0.05
        ? 1
        : q < 0.1
          ? 0.15
          : q < 0.16
            ? 0.9
            : Math.max(0, 0.9 - (q - 0.16) * 5);
    g.save();
    g.globalAlpha *= 0.55 + 0.45 * Math.min(1, flash + 0.35);
    put(bolt(), 0.05, 0.245, 0.5 + flash * 0.02);
    g.restore();
  }
  if (hasCloud) {
    if (m.cloud === "gray" && !falls)
      g.drawImage(cloud("few"), 0.02 - drift, -0.36, 0.62, 0.62);
    put(cloud(m.cloud === "none" ? "fair" : m.cloud), cx, cy, cw);
    if (flash > 0.05) {
      g.save();
      g.globalAlpha *= flash * 0.5;
      g.globalCompositeOperation = "lighter";
      put(cloud("dark"), cx, cy, cw);
      g.restore();
    }
  }
  if (m.fog || m.wind) {
    g.lineCap = "round";
    const rows = m.fog ? 4 : 3;
    for (let i = 0; i < rows; i++) {
      const yy = (hasCloud ? 0.2 : -0.16) + i * (m.fog ? 0.105 : 0.13);
      const slide = 0.05 * Math.sin(t * 0.55 + i * 1.7);
      const w = 0.4 - (i % 2) * 0.08;
      const l = g.createLinearGradient(-w + slide, 0, w + slide, 0);
      l.addColorStop(0, "rgba(220,232,246,0)");
      l.addColorStop(0.3, "rgba(226,237,250,0.92)");
      l.addColorStop(0.75, "rgba(206,222,240,0.85)");
      l.addColorStop(
        1,
        m.wind ? "rgba(226,237,250,0.95)" : "rgba(220,232,246,0)",
      );
      g.strokeStyle = l;
      g.lineWidth = m.fog ? 0.052 : 0.036;
      g.beginPath();
      if (m.wind) {
        const run = part(t * 0.45 + i * 0.33);
        g.setLineDash([0.7, 1.4]);
        g.lineDashOffset = 0.7 - run * 2.1;
        g.moveTo(-w, yy);
        g.lineTo(w * 0.55, yy);
        g.arc(
          w * 0.55,
          yy - 0.07 * (i === 1 ? -1 : 1),
          0.07,
          i === 1 ? -Math.PI / 2 : Math.PI / 2,
          i === 1 ? Math.PI * 0.8 : -Math.PI * 0.8,
          i !== 1,
        );
        g.stroke();
        g.setLineDash([]);
        g.globalAlpha *= 0.45;
        g.stroke();
        g.globalAlpha /= 0.45;
      } else {
        g.moveTo(-w + slide, yy);
        g.lineTo(w + slide, yy);
        g.stroke();
      }
    }
  }
  g.restore();
}
