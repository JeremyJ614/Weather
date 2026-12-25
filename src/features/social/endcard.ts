import type { BrandKit } from "@/lib/social/kit";
import { kitLogo } from "./mark";

/**
 * The end card (upgrade 12.1, zzw8:7): the last seconds of every Social Corner video, drawn on the
 * clip's own last frame. Every picture depends on the time alone (no memory from frame to frame),
 * so a stopped video can pick up inside it and the phone and the server draw the same one.
 */
type Ctx = CanvasRenderingContext2D & { letterSpacing?: string };
const TAU = Math.PI * 2;
const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const out3 = (t: number) => 1 - (1 - clamp(t)) ** 3;
const smooth = (t: number) => {
  const x = clamp(t);
  return x * x * (3 - 2 * x);
};
/** 0 to 1 with one soft overshoot. */
const spring = (t: number) =>
  t <= 0 ? 0 : 1 - Math.exp(-6.2 * t) * Math.cos(8.4 * t);
const rnd = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};
const rgba = (hex: string, a: number) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
};
const sheet = (w: number, h: number) => {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return [c, c.getContext("2d")! as Ctx] as const;
};

type Scene = (g: Ctx, t: number, T: number) => void;
type Set = {
  w: number;
  h: number;
  /** One 1080th of the picture's short side. */
  u: number;
  kit: BrandKit;
  /** The clip's last frame, and a soft copy of it. */
  was: HTMLCanvasElement;
  soft: HTMLCanvasElement;
  /** Middle of the logo. */
  cx: number;
  cy: number;
};

/** Zooms a picture gently about the middle. */
const cover = (g: Ctx, c: HTMLCanvasElement, s: Set, z: number) =>
  g.drawImage(c, (s.w - s.w * z) / 2, (s.h - s.h * z) / 2, s.w * z, s.h * z);

/** The last frame frosts over; rain sits on the glass and a few drops run. */
function glass(s: Set): Scene {
  const { w, h, u, kit, was, soft } = s;
  const drop = (r: number, x: number, y: number) => {
    const [c, g] = sheet(r * 2 + 4, r * 2.3 + 4);
    g.translate(c.width / 2, c.height / 2);
    g.beginPath();
    g.ellipse(0, 0, r, r * 1.12, 0, 0, TAU);
    g.save();
    g.clip();
    // A drop is a tiny wide lens: it shows the picture behind it upside down.
    const see = r * 9;
    g.scale(-1, -1);
    g.drawImage(
      was,
      clamp(x - see, 0, Math.max(0, w - see * 2)),
      clamp(y - see, 0, Math.max(0, h - see * 2)),
      Math.min(w, see * 2),
      Math.min(h, see * 2),
      -r,
      -r * 1.15,
      r * 2,
      r * 2.3,
    );
    g.scale(-1, -1);
    const shade = g.createLinearGradient(0, -r, 0, r * 1.1);
    shade.addColorStop(0, "rgba(0,4,12,0.62)");
    shade.addColorStop(0.55, "rgba(0,4,12,0.1)");
    shade.addColorStop(1, "rgba(255,255,255,0.42)");
    g.fillStyle = shade;
    g.fillRect(-r, -r * 1.2, r * 2, r * 2.4);
    g.restore();
    g.lineWidth = Math.max(0.6, r * 0.07);
    g.strokeStyle = "rgba(255,255,255,0.28)";
    g.stroke();
    g.beginPath();
    g.ellipse(-r * 0.34, -r * 0.46, r * 0.2, r * 0.13, -0.6, 0, TAU);
    g.fillStyle = "rgba(255,255,255,0.9)";
    g.fill();
    return c;
  };
  const drops = Array.from({ length: 46 }, (_, i) => {
    const x = rnd(i + 1) * w;
    const y = rnd(i + 71) * h;
    const r = (4 + rnd(i + 143) ** 2.4 * 24) * u;
    return { x, y, at: rnd(i + 211) * 0.5, c: drop(r, x, y) };
  });
  const runs = Array.from({ length: 6 }, (_, i) => {
    const x = (0.06 + 0.88 * ((i + rnd(i + 311) * 0.8) / 6)) * w;
    const y = rnd(i + 331) * h * 0.35;
    const r = (9 + rnd(i + 351) * 8) * u;
    return { x, y, r, v: (0.2 + rnd(i + 371) * 0.3) * h, c: drop(r, x, y) };
  });
  return (g, t, T) => {
    const k = smooth(t / 0.55);
    const z = 1 + 0.07 * out3(t / T);
    cover(g, was, s, z);
    g.globalAlpha = k;
    cover(g, soft, s, z);
    const ink = g.createLinearGradient(0, 0, 0, h);
    ink.addColorStop(0, rgba(kit.ink, 0.6));
    ink.addColorStop(0.5, rgba(kit.ink, 0.74));
    ink.addColorStop(1, rgba(kit.ink, 0.88));
    g.fillStyle = ink;
    g.fillRect(0, 0, w, h);
    g.globalAlpha = 1;
    // One ring of light opens from the logo as the glass closes.
    const q = (t - 0.06) / 0.85;
    if (q > 0 && q < 1) {
      const r = out3(q) * Math.hypot(w, h) * 0.62;
      const ring = g.createRadialGradient(s.cx, s.cy, r * 0.72, s.cx, s.cy, r);
      const a = (1 - q) ** 1.6;
      ring.addColorStop(0, rgba(kit.glow, 0));
      ring.addColorStop(0.7, rgba(kit.glow, 0.34 * a));
      ring.addColorStop(0.9, `rgba(255,255,255,${0.42 * a})`);
      ring.addColorStop(1, rgba(kit.glow, 0));
      g.globalCompositeOperation = "lighter";
      g.fillStyle = ring;
      g.fillRect(0, 0, w, h);
      g.globalCompositeOperation = "source-over";
    }
    for (const d of drops) {
      const a = smooth((t - 0.12 - d.at) / 0.35);
      if (a <= 0) continue;
      const z = 0.7 + 0.3 * a;
      g.globalAlpha = a * 0.92;
      g.drawImage(
        d.c,
        d.x - (d.c.width * z) / 2,
        d.y - (d.c.height * z) / 2,
        d.c.width * z,
        d.c.height * z,
      );
    }
    for (const d of runs) {
      const tt = t - 0.3;
      if (tt <= 0) continue;
      const y = d.y + d.v * tt * (0.35 + 0.65 * Math.min(1, tt));
      const trail = g.createLinearGradient(0, d.y, 0, y);
      trail.addColorStop(0, "rgba(255,255,255,0)");
      trail.addColorStop(1, "rgba(255,255,255,0.2)");
      g.globalAlpha = smooth(tt / 0.3);
      g.fillStyle = trail;
      g.fillRect(d.x - d.r * 0.4, d.y, d.r * 0.8, Math.max(0, y - d.y));
      g.drawImage(d.c, d.x - d.c.width / 2, y - d.c.height / 2);
    }
    g.globalAlpha = 1;
  };
}

/** A beam sweeps the picture away, then keeps turning over the rings. */
function radar(s: Set): Scene {
  const { w, h, u, kit, was, cx, cy } = s;
  const R = Math.hypot(Math.max(cx, w - cx), Math.max(cy, h - cy)) + 4;
  const [plate, p] = sheet(w, h);
  const deep = p.createRadialGradient(cx, cy, 0, cx, cy, R);
  deep.addColorStop(0, rgba(kit.glow, 0.26));
  deep.addColorStop(0.45, rgba(kit.glow, 0.07));
  deep.addColorStop(1, "rgba(0,0,0,0.55)");
  p.fillStyle = kit.ink;
  p.fillRect(0, 0, w, h);
  p.fillStyle = deep;
  p.fillRect(0, 0, w, h);
  p.lineWidth = Math.max(1, 1.6 * u);
  const gap = 118 * u;
  for (let r = gap; r < R; r += gap) {
    p.strokeStyle = rgba(kit.glow, 0.3 * (1 - r / R) + 0.05);
    p.beginPath();
    p.arc(cx, cy, r, 0, TAU);
    p.stroke();
  }
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * TAU;
    const long = i % 6 === 0;
    p.strokeStyle = rgba(kit.glow, long ? 0.16 : 0.07);
    p.beginPath();
    p.moveTo(cx + Math.cos(a) * gap * 2, cy + Math.sin(a) * gap * 2);
    const e = long ? R : gap * 2 + 14 * u;
    p.lineTo(cx + Math.cos(a) * e, cy + Math.sin(a) * e);
    p.stroke();
  }
  const blips = Array.from({ length: 22 }, (_, i) => ({
    a: rnd(i + 5) * TAU,
    d: (0.24 + rnd(i + 45) * 0.66) * R,
    r: (4 + rnd(i + 85) * 13) * u,
  }));
  const WIPE = 0.75;
  return (g, t) => {
    const k = smooth(t / WIPE);
    const beam = -Math.PI / 2 + TAU * k + Math.max(0, t - WIPE) * 1.5;
    g.drawImage(was, 0, 0, w, h);
    g.save();
    if (k < 1) {
      g.beginPath();
      g.moveTo(cx, cy);
      g.arc(cx, cy, R, -Math.PI / 2, -Math.PI / 2 + TAU * k);
      g.closePath();
      g.clip();
    }
    g.drawImage(plate, 0, 0);
    g.globalCompositeOperation = "lighter";
    for (const b of blips) {
      // How long ago the beam went by decides how bright an echo still is.
      const gone = (((beam - b.a) % TAU) + TAU) % TAU;
      const a = Math.exp(-gone / 1.1) * (k < 1 || t > WIPE ? 1 : 0);
      if (a < 0.03) continue;
      const x = cx + Math.cos(b.a) * b.d;
      const y = cy + Math.sin(b.a) * b.d;
      const glow = g.createRadialGradient(x, y, 0, x, y, b.r * 2.6);
      glow.addColorStop(0, rgba(kit.accent, 0.9 * a));
      glow.addColorStop(0.35, rgba(kit.accent, 0.36 * a));
      glow.addColorStop(1, rgba(kit.accent, 0));
      g.fillStyle = glow;
      g.fillRect(x - b.r * 2.6, y - b.r * 2.6, b.r * 5.2, b.r * 5.2);
    }
    // The beam's afterglow: brightest at the beam, gone a third of a turn behind it.
    const cone = g.createConicGradient(beam - TAU / 3, cx, cy);
    cone.addColorStop(0, rgba(kit.glow, 0));
    cone.addColorStop(0.2, rgba(kit.glow, 0.05));
    cone.addColorStop(1 / 3, rgba(kit.glow, 0.42));
    cone.addColorStop(1 / 3 + 0.0005, rgba(kit.glow, 0));
    cone.addColorStop(1, rgba(kit.glow, 0));
    g.fillStyle = cone;
    g.fillRect(0, 0, w, h);
    g.restore();
    g.save();
    g.globalCompositeOperation = "lighter";
    g.lineCap = "round";
    for (const [lw, a] of [
      [9 * u, 0.16],
      [2.4 * u, 0.95],
    ] as const) {
      g.strokeStyle = lw < 4 * u ? `rgba(255,255,255,${a})` : rgba(kit.glow, a);
      g.lineWidth = lw;
      g.beginPath();
      g.moveTo(cx, cy);
      g.lineTo(cx + Math.cos(beam) * R, cy + Math.sin(beam) * R);
      g.stroke();
    }
    g.restore();
  };
}

const STRIKE = 0.34;
/** Never more than two flashes, the second one faint: easy on the eyes. */
const flash = (t: number) =>
  (t < STRIKE ? 0 : Math.exp(-(t - STRIKE) * 6.5)) +
  (t < STRIKE + 0.34 ? 0 : 0.3 * Math.exp(-(t - STRIKE - 0.34) * 8));

/** The picture goes dark, then one strike lights the logo. */
function bolt(s: Set, top: number): Scene {
  const { w, h, u, kit, soft, was, cx } = s;
  type P = [number, number];
  const jag = (a: P, b: P, amp: number, seed: number, deep: number): P[] => {
    if (deep === 0) return [a, b];
    const m: P = [
      (a[0] + b[0]) / 2 + (rnd(seed) - 0.5) * amp,
      (a[1] + b[1]) / 2 + (rnd(seed + 0.5) - 0.5) * amp * 0.35,
    ];
    return [
      ...jag(a, m, amp * 0.55, seed * 2.1 + 1, deep - 1).slice(0, -1),
      ...jag(m, b, amp * 0.55, seed * 2.7 + 2, deep - 1),
    ];
  };
  const main = jag([cx + w * 0.17, -20], [cx, top + 30 * u], w * 0.3, 7.3, 6);
  const arms = [0.28, 0.46, 0.63].map((at, i) => {
    const a = main[Math.round(main.length * at)];
    const side = i % 2 ? -1 : 1;
    return jag(
      a,
      [a[0] + side * w * (0.2 + 0.1 * rnd(i)), a[1] + h * 0.13],
      w * 0.14,
      i + 21.4,
      4,
    );
  });
  const [art, a] = sheet(w, h);
  a.lineJoin = a.lineCap = "round";
  a.globalCompositeOperation = "lighter";
  const trace = (p: P[], k: number) => {
    for (const [lw, c] of [
      [44, rgba(kit.glow, 0.1)],
      [18, rgba(kit.glow, 0.32)],
      [7, rgba(kit.glow, 0.9)],
      [3, "rgba(255,255,255,1)"],
    ] as const) {
      a.lineWidth = lw * u * k;
      a.strokeStyle = c;
      a.beginPath();
      p.forEach(([x, y], i) => (i ? a.lineTo(x, y) : a.moveTo(x, y)));
      a.stroke();
    }
  };
  trace(main, 1);
  arms.forEach((p) => trace(p, 0.5));
  // Storm cloud along the top, seen only when something lights it.
  const [sky, k] = sheet(w / 2, h / 2);
  for (let i = 0; i < 60; i++) {
    const x = rnd(i + 401) * sky.width;
    const y = rnd(i + 431) ** 1.7 * sky.height * 0.5;
    const r = (60 + rnd(i + 461) * 150) * u * 0.5;
    const puff = k.createRadialGradient(x, y - r * 0.2, 0, x, y, r);
    puff.addColorStop(0, `rgba(225,235,255,${0.1 + rnd(i + 491) * 0.12})`);
    puff.addColorStop(0.6, rgba(kit.glow, 0.05));
    puff.addColorStop(1, "rgba(0,0,0,0)");
    k.fillStyle = puff;
    k.fillRect(x - r, y - r, r * 2, r * 2);
  }
  return (g, t, T) => {
    const dark = smooth(t / 0.28);
    const f = flash(t);
    const z = 1 + 0.05 * out3(t / T);
    cover(g, was, s, z);
    g.globalAlpha = dark;
    cover(g, soft, s, z);
    g.fillStyle = rgba(kit.ink, 0.86);
    g.fillRect(0, 0, w, h);
    g.globalAlpha = 1;
    g.globalCompositeOperation = "lighter";
    g.globalAlpha = clamp(0.3 * dark + f);
    g.drawImage(sky, 0, 0, w, h);
    if (f > 0.02) {
      g.globalAlpha = clamp(f * 1.25);
      g.drawImage(art, 0, 0);
      g.globalAlpha = 1;
      const lit = g.createRadialGradient(cx, top, 0, cx, top, h * 0.8);
      lit.addColorStop(0, `rgba(235,243,255,${0.55 * f})`);
      lit.addColorStop(0.4, rgba(kit.glow, 0.26 * f));
      lit.addColorStop(1, rgba(kit.glow, 0));
      g.fillStyle = lit;
      g.fillRect(0, 0, w, h);
    }
    g.globalAlpha = 1;
    // Rain, always falling.
    g.strokeStyle = "rgba(200,220,255,0.2)";
    g.lineWidth = Math.max(1, 1.5 * u);
    g.beginPath();
    for (let i = 0; i < 90; i++) {
      const v = 1.5 + rnd(i + 601) * 0.9;
      const y = ((rnd(i + 641) + t * v) % 1.15) * h - h * 0.1;
      const x = rnd(i + 681) * w * 1.15 - y * 0.12;
      const l = (22 + rnd(i + 721) * 34) * u;
      g.moveTo(x, y);
      g.lineTo(x - l * 0.12, y + l);
    }
    g.stroke();
    g.globalCompositeOperation = "source-over";
  };
}

export type EndCard = { draw: (t: number, T: number) => HTMLCanvasElement };

/** Loads the logo and the faces, lays the card out for this shape, and draws any moment of it. */
export async function endCard(
  kit: BrandKit,
  w: number,
  h: number,
  last: CanvasImageSource | null,
): Promise<EndCard> {
  const root = getComputedStyle(document.documentElement);
  const body = getComputedStyle(document.body).fontFamily;
  const disp =
    root.getPropertyValue("--ff-barlowc").trim() ||
    root.getPropertyValue("--font-display").trim() ||
    body;
  const [logo] = await Promise.all([
    kit.logoOn ? kitLogo(kit, true) : null,
    ...[`800 80px ${disp}`, `700 40px ${disp}`, `500 30px ${body}`].map((f) =>
      document.fonts.load(f, "AaZz 0189@.").catch(() => {}),
    ),
  ]);

  const [was, wg] = sheet(w, h);
  wg.fillStyle = kit.ink;
  wg.fillRect(0, 0, w, h);
  if (last) wg.drawImage(last, 0, 0, w, h);
  // Soft: shrunk twice, blurred small, and stretched back. One pass, whatever the size.
  const [half, hg] = sheet(w / 4, h / 4);
  hg.imageSmoothingQuality = "high";
  hg.drawImage(was, 0, 0, half.width, half.height);
  const [soft, sg] = sheet(w / 10, h / 10);
  sg.imageSmoothingQuality = "high";
  sg.filter = `blur(${Math.max(1, w / 420)}px)`;
  const over = soft.width * 0.04;
  sg.drawImage(
    half,
    -over,
    -over,
    soft.width + 2 * over,
    soft.height + 2 * over,
  );

  // The stack, top to bottom, sized for the shape and shrunk together when it is too tall.
  const u0 = Math.min(w, h * 0.92) / 1080;
  const ratio = logo ? logo.naturalWidth / logo.naturalHeight : 1;
  const site = kit.site;
  const handle = kit.handle;
  const plan = (f: number) => {
    const u = u0 * f;
    const L = logo ? Math.min(h * 0.36, (w * 0.6) / ratio) * f : 0;
    const rows = [
      { k: "logo", h: L, gap: 26 * u },
      { k: "line", h: kit.end.line ? 84 * u : 0, gap: 12 * u },
      { k: "sub", h: kit.end.sub ? 38 * u : 0, gap: 24 * u },
      { k: "rule", h: site || handle ? 3 * u : 0, gap: 26 * u },
      { k: "site", h: site ? 66 * u : 0, gap: 18 * u },
      { k: "handle", h: handle ? 44 * u : 0, gap: 0 },
    ].filter((r) => r.h > 0);
    const all = rows.reduce(
      (n, r, i) => n + r.h + (i < rows.length - 1 ? r.gap : 0),
      0,
    );
    return { u, rows, all };
  };
  let p = plan(1);
  if (p.all > h * 0.86) p = plan((h * 0.86) / p.all);
  const { u } = p;
  const at: Record<string, { y: number; h: number }> = {};
  let y = (h - p.all) / 2;
  for (const r of p.rows) {
    at[r.k] = { y, h: r.h };
    y += r.h + r.gap;
  }
  const cx = w / 2;
  const mid = at.logo ?? { y: h * 0.36, h: 0 };
  const set: Set = { w, h, u, kit, was, soft, cx, cy: mid.y + mid.h / 2 };
  const back =
    kit.end.style === "radar"
      ? radar(set)
      : kit.end.style === "bolt"
        ? bolt(set, mid.y)
        : glass(set);

  /** Words drawn once, with their shadow, on their own sheet. */
  const print = (
    text: string,
    size: number,
    weight: number,
    face: string,
    fill: (g: Ctx, tw: number, th: number) => string | CanvasGradient,
    track: number,
    room: number,
  ) => {
    let px = size;
    const [m, mg] = sheet(8, 8);
    const font = () => `${weight} ${px}px ${face}`;
    const wide = () => {
      mg.font = font();
      mg.letterSpacing = `${track * px}px`;
      return mg.measureText(text).width;
    };
    while (wide() > room && px > 8) px *= 0.94;
    const tw = wide();
    const pad = px * 0.5;
    const [c, g] = sheet(tw + pad * 2, px * 1.5 + pad);
    g.font = font();
    g.letterSpacing = `${track * px}px`;
    g.textBaseline = "alphabetic";
    g.shadowColor = "rgba(0,0,0,0.6)";
    g.shadowBlur = px * 0.22;
    g.shadowOffsetY = px * 0.04;
    g.fillStyle = fill(g, tw, px);
    g.fillText(text, pad, px * 1.18);
    void m;
    const stops = [...text].map((_, i) => {
      mg.font = font();
      mg.letterSpacing = `${track * px}px`;
      return pad + mg.measureText([...text].slice(0, i + 1).join("")).width;
    });
    return { c, px, pad, stops, tw };
  };
  const line = at.line
    ? print(
        kit.end.line.toUpperCase(),
        at.line.h * 0.98,
        800,
        disp,
        (g, _tw, px) => {
          const f = g.createLinearGradient(0, px * 0.3, 0, px * 1.2);
          f.addColorStop(0, "#ffffff");
          f.addColorStop(0.55, "#f3f6ff");
          f.addColorStop(1, kit.accent);
          return f;
        },
        0.015,
        w * 0.88,
      )
    : null;
  const sub = at.sub
    ? print(
        kit.end.sub,
        at.sub.h * 0.92,
        500,
        body,
        () => "rgba(236,241,255,0.86)",
        0,
        w * 0.84,
      )
    : null;
  const name = at.site
    ? print(
        site.toUpperCase(),
        at.site.h * 0.56,
        700,
        disp,
        () => kit.accent,
        0.09,
        w * 0.7,
      )
    : null;
  const who = at.handle
    ? print(
        handle,
        at.handle.h * 0.86,
        700,
        disp,
        () => "rgba(255,255,255,0.92)",
        0.03,
        w * 0.8,
      )
    : null;

  // The logo at its size, and a sheet for the light that runs over it.
  const lw = mid.h * ratio;
  const [mark, kg] = sheet(lw || 1, mid.h || 1);
  if (logo && mid.h) {
    kg.imageSmoothingQuality = "high";
    kg.drawImage(logo, 0, 0, mark.width, mark.height);
  }
  const [glint, gg] = sheet(mark.width, mark.height);
  // Soft rays, turned slowly behind the logo.
  const rr = Math.max(260 * u, mid.h * 1.15);
  const [rays, yg] = sheet(rr, rr);
  yg.translate(rr / 2, rr / 2);
  for (let i = 0; i < 14; i++) {
    yg.rotate(TAU / 14);
    const f = yg.createLinearGradient(0, 0, 0, -rr / 2);
    f.addColorStop(0, rgba(kit.accent, 0.24));
    f.addColorStop(1, rgba(kit.accent, 0));
    yg.fillStyle = f;
    yg.beginPath();
    yg.moveTo(0, 0);
    yg.lineTo(-rr * 0.045, -rr / 2);
    yg.lineTo(rr * (i % 2 ? 0.03 : 0.06), -rr / 2);
    yg.fill();
  }

  const [out, g] = sheet(w, h);
  g.imageSmoothingQuality = "high";
  // Lightning brings the logo itself; the others wait a beat for the picture to settle.
  const t0 = kit.end.style === "bolt" ? STRIKE : 0.16;
  return {
    draw(t, T) {
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.globalAlpha = 1;
      g.globalCompositeOperation = "source-over";
      back(g, t, T);
      g.globalAlpha = 1;
      g.globalCompositeOperation = "source-over";
      if (logo && mid.h) {
        const q = (t - t0) / 0.62;
        const a = clamp((t - t0) / (kit.end.style === "bolt" ? 0.05 : 0.24));
        if (a > 0) {
          const breath = 0.86 + 0.14 * Math.sin(t * 2.6);
          g.save();
          g.translate(cx, set.cy);
          g.globalCompositeOperation = "lighter";
          g.globalAlpha = 0.85 * a * breath;
          g.rotate(t * 0.12);
          const rz = 1.9 * out3(q);
          g.drawImage(rays, (-rr * rz) / 2, (-rr * rz) / 2, rr * rz, rr * rz);
          g.restore();
          const z = 0.72 + 0.28 * spring(q);
          const W = mark.width * z;
          const H = mark.height * z;
          g.save();
          g.globalAlpha = a;
          g.shadowColor = "rgba(0,0,0,0.55)";
          g.shadowBlur = 34 * u;
          g.shadowOffsetY = 10 * u;
          g.drawImage(mark, cx - W / 2, set.cy - H / 2, W, H);
          g.restore();
          // A streak of light, once as it lands and once more before the end.
          for (const from of [t0 + 0.42, T - 0.95]) {
            const s = (t - from) / 0.75;
            if (s <= 0 || s >= 1) continue;
            gg.globalCompositeOperation = "source-over";
            gg.clearRect(0, 0, glint.width, glint.height);
            gg.drawImage(mark, 0, 0);
            gg.globalCompositeOperation = "source-in";
            const x = (-0.5 + 2 * smooth(s)) * glint.width;
            const f = gg.createLinearGradient(
              x - glint.width * 0.22,
              0,
              x + glint.width * 0.22,
              glint.height * 0.34,
            );
            f.addColorStop(0, "rgba(255,255,255,0)");
            f.addColorStop(0.5, "rgba(255,255,255,0.85)");
            f.addColorStop(1, "rgba(255,255,255,0)");
            gg.fillStyle = f;
            gg.fillRect(0, 0, glint.width, glint.height);
            g.save();
            g.globalCompositeOperation = "lighter";
            g.globalAlpha = 0.7;
            g.drawImage(glint, cx - W / 2, set.cy - H / 2, W, H);
            g.restore();
          }
        }
      }
      if (line) {
        // Letters rise one after another; each is a slice of the finished words.
        const x0 = cx - line.tw / 2 - line.pad;
        const y0 = at.line.y - line.px * 0.32;
        line.stops.forEach((end, i) => {
          const q = (t - t0 - 0.3 - i * 0.02) / 0.42;
          if (q <= 0) return;
          const from = i ? line.stops[i - 1] : 0;
          const to = i === line.stops.length - 1 ? line.c.width : end;
          g.globalAlpha = clamp(q * 1.5);
          g.drawImage(
            line.c,
            from,
            0,
            to - from,
            line.c.height,
            x0 + from,
            y0 + (1 - out3(q)) * line.px * 0.6,
            to - from,
            line.c.height,
          );
        });
      }
      const rise = (
        w: { c: HTMLCanvasElement; tw: number; pad: number; px: number } | null,
        y: number,
        from: number,
      ) => {
        const q = (t - t0 - from) / 0.45;
        if (!w || q <= 0) return;
        g.globalAlpha = clamp(q);
        g.drawImage(
          w.c,
          cx - w.tw / 2 - w.pad,
          y - w.px * 0.34 + (1 - out3(q)) * w.px * 0.5,
        );
      };
      if (at.sub) rise(sub, at.sub.y, 0.52);
      if (at.rule) {
        const q = out3((t - t0 - 0.55) / 0.5);
        const half = w * 0.26 * q;
        if (half > 1) {
          const f = g.createLinearGradient(cx - half, 0, cx + half, 0);
          f.addColorStop(0, rgba(kit.accent, 0));
          f.addColorStop(0.5, kit.accent);
          f.addColorStop(1, rgba(kit.accent, 0));
          g.globalAlpha = 1;
          g.fillStyle = f;
          g.fillRect(cx - half, at.rule.y, half * 2, Math.max(1.5, at.rule.h));
        }
      }
      if (name && at.site) {
        const q = (t - t0 - 0.62) / 0.5;
        if (q > 0) {
          const H = at.site.h;
          const W = (name.tw + H * 1.1) * (0.3 + 0.7 * out3(q));
          g.globalAlpha = clamp(q * 1.6);
          g.beginPath();
          g.roundRect(cx - W / 2, at.site.y, W, H, H / 2);
          g.fillStyle = rgba(kit.ink, 0.6);
          g.fill();
          g.save();
          g.shadowColor = kit.accent;
          g.shadowBlur = 22 * u;
          g.strokeStyle = kit.accent;
          g.lineWidth = Math.max(1.2, 2.4 * u);
          g.stroke();
          g.restore();
          const a = clamp((q - 0.45) / 0.45);
          if (a > 0) {
            g.globalAlpha = a;
            g.drawImage(
              name.c,
              cx - name.tw / 2 - name.pad,
              at.site.y + H / 2 - name.px * 0.83,
            );
          }
        }
      }
      if (at.handle) rise(who, at.handle.y, 0.85);
      g.globalAlpha = 1;
      return out;
    },
  };
}
