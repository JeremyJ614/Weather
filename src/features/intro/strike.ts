/**
 * The intro's last beat: lightning hits the lettering, which blows apart in the logo's own
 * tile colors, and the StormSync Media logo is what's left standing, still crackling.
 * Canvas and transforms only; it runs once and removes itself.
 */
const LOGO = "/brand/sswx-logo-720.webp";
const TILES = [
  "#e8412f",
  "#45c14f",
  "#2f86ea",
  "#f4c532",
  "#9144d6",
  "#dff3ff",
];
const LENGTH = 1950;

type P = { x: number; y: number };
type Spark = P & {
  vx: number;
  vy: number;
  r: number;
  a: number;
  va: number;
  life: number;
  hue: string;
  tile: boolean;
};

const rnd = (a: number, b: number) => a + Math.random() * (b - a);

/** A jagged line between two points, by midpoint displacement. */
function jag(a: P, b: P, rough: number, depth = 5): P[] {
  let pts = [a, b];
  let off = Math.hypot(b.x - a.x, b.y - a.y) * rough;
  for (let d = 0; d < depth; d++) {
    const next: P[] = [pts[0]];
    for (let i = 1; i < pts.length; i++) {
      const p = pts[i - 1];
      const q = pts[i];
      next.push(
        {
          x: (p.x + q.x) / 2 + rnd(-off, off),
          y: (p.y + q.y) / 2 + rnd(-off, off),
        },
        q,
      );
    }
    pts = next;
    off *= 0.52;
  }
  return pts;
}

/** Starts fetching the logo while the 3D part plays, so it is ready for the strike. */
export function preloadStrike() {
  new Image().src = LOGO;
}

export function playStrike(
  host: HTMLElement,
  letters: HTMLElement | null,
  onEnd: () => void,
): () => void {
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const W = host.clientWidth;
  const H = host.clientHeight;
  const dpr = Math.min(devicePixelRatio || 1, 2);
  const tall = Math.min(W * 0.92, H * 0.56, 560);
  const wide = (tall * 677) / 720;
  const cx = W / 2;
  const cy = H * 0.46;

  const wrap = document.createElement("div");
  wrap.style.cssText =
    "position:absolute;inset:0;overflow:hidden;contain:strict";
  const box = document.createElement("div");
  box.style.cssText = `position:absolute;left:${cx - wide / 2}px;top:${cy - tall / 2}px;width:${wide}px;height:${tall}px;opacity:0`;
  const img = document.createElement("img");
  img.src = LOGO;
  img.alt = "StormSync Media";
  img.style.cssText = "display:block;width:100%;height:100%";
  // A gleam that crosses the artwork only, cut to its shape.
  const cut = document.createElement("div");
  cut.style.cssText = `position:absolute;inset:0;overflow:hidden;-webkit-mask:url(${LOGO}) center/100% 100% no-repeat;mask:url(${LOGO}) center/100% 100% no-repeat;mix-blend-mode:screen`;
  const gleam = document.createElement("div");
  gleam.style.cssText =
    "position:absolute;inset:-20% auto -20% 0;width:46%;transform:translateX(-140%) skewX(-18deg);background:linear-gradient(90deg,transparent,rgb(214 236 255/.75),transparent)";
  cut.append(gleam);
  box.append(img, cut);
  const cv = document.createElement("canvas");
  cv.width = W * dpr;
  cv.height = H * dpr;
  cv.style.cssText = "position:absolute;inset:0;width:100%;height:100%";
  const flash = document.createElement("div");
  flash.style.cssText = `position:absolute;inset:0;opacity:0;background:radial-gradient(circle at 50% 46%,rgb(222 240 255/.95),rgb(120 170 255/.35) 34%,transparent 70%)`;
  wrap.append(flash, box, cv);
  host.append(wrap);
  const g = cv.getContext("2d")!;
  g.scale(dpr, dpr);

  if (calm) {
    letters?.animate({ opacity: [1, 0] }, { duration: 300, fill: "forwards" });
    box.animate({ opacity: [0, 1] }, { duration: 400, fill: "forwards" });
    const t = setTimeout(onEnd, 1500);
    return () => {
      clearTimeout(t);
      wrap.remove();
    };
  }

  const bolt = jag({ x: cx + W * 0.16, y: -20 }, { x: cx, y: cy }, 0.13, 6);
  const forks = [0.3, 0.48, 0.66, 0.8].map((k) => {
    const from = bolt[Math.floor(bolt.length * k)];
    const side = Math.random() < 0.5 ? -1 : 1;
    return jag(
      from,
      { x: from.x + side * rnd(50, 130), y: from.y + rnd(60, 150) },
      0.16,
      4,
    );
  });
  const sparks: Spark[] = Array.from({ length: 84 }, (_, i) => {
    const a = rnd(0, Math.PI * 2);
    const v = rnd(120, 620);
    return {
      x: cx + rnd(-wide * 0.3, wide * 0.3),
      y: cy + rnd(-14, 14),
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v - 80,
      r: i % 3 ? rnd(1, 2.4) : rnd(4, 9),
      a: rnd(0, 6),
      va: rnd(-9, 9),
      life: rnd(0.55, 1.25),
      hue: TILES[i % TILES.length],
      tile: i % 3 === 0,
    };
  });

  const line = (pts: P[], w: number, a: number, color = "#e9f6ff") => {
    g.globalAlpha = a;
    g.lineJoin = g.lineCap = "round";
    for (const [lw, c, al] of [
      [w * 5, "rgb(110 170 255/.16)", 1],
      [w * 2.2, "rgb(150 205 255/.45)", 1],
      [w, color, 1],
    ] as const) {
      g.globalAlpha = a * al;
      g.lineWidth = lw;
      g.strokeStyle = c;
      g.beginPath();
      pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
      g.stroke();
    }
    g.globalAlpha = 1;
  };
  /** Little arcs that crawl along the frame, new ones every few frames. */
  let arcs: { pts: P[]; until: number }[] = [];
  const edge = (): P => {
    const s = Math.floor(rnd(0, 4));
    const k = rnd(-0.36, 0.36);
    return s < 2
      ? { x: cx + (s ? 0.3 : -0.4) * wide, y: cy + k * tall }
      : { x: cx + k * wide * 0.9, y: cy + (s === 2 ? -0.32 : 0.42) * tall };
  };

  const opts = { fill: "forwards" as const };
  letters?.animate(
    [
      { transform: "scale(1)", opacity: 1 },
      { transform: "scale(1.6)", opacity: 0 },
    ],
    { duration: 280, delay: 95, easing: "cubic-bezier(.3,0,.8,.4)", ...opts },
  );
  flash.animate(
    { opacity: [0, 1, 0.35, 0.5, 0] },
    { duration: 720, delay: 80, easing: "ease-out", ...opts },
  );
  box.animate(
    [
      { transform: "scale(2.1) rotate(-4deg)", opacity: 0 },
      { transform: "scale(1.5) rotate(-2deg)", opacity: 1, offset: 0.18 },
      { transform: "scale(.955) rotate(.4deg)", opacity: 1, offset: 0.58 },
      { transform: "scale(1.012)", opacity: 1, offset: 0.8 },
      { transform: "scale(1)", opacity: 1 },
    ],
    { duration: 640, delay: 110, easing: "cubic-bezier(.2,.7,.25,1)", ...opts },
  );
  img.animate([{ transform: "scale(1)" }, { transform: "scale(1.035)" }], {
    duration: 2200,
    delay: 700,
    easing: "ease-out",
    ...opts,
  });
  gleam.animate(
    [
      { transform: "translateX(-140%) skewX(-18deg)" },
      { transform: "translateX(300%) skewX(-18deg)" },
    ],
    { duration: 950, delay: 720, easing: "cubic-bezier(.45,0,.3,1)", ...opts },
  );

  let raf = 0;
  let last = 0;
  const t0 = performance.now();
  const frame = (now: number) => {
    const t = now - t0;
    const dt = Math.min(0.04, (now - (last || now)) / 1000);
    last = now;
    g.clearRect(0, 0, W, H);
    // The bolt drops, then flickers out.
    if (t < 430) {
      const grown = Math.max(2, Math.ceil(bolt.length * Math.min(1, t / 95)));
      const a =
        t < 130 ? 1 : (1 - (t - 130) / 300) * (0.6 + 0.4 * Math.sin(t / 14));
      line(bolt.slice(0, grown), 3.2, Math.max(0, a));
      if (t > 80) forks.forEach((f) => line(f, 1.4, Math.max(0, a * 0.8)));
    }
    if (t > 100) {
      // Two shock rings.
      for (const [d, s] of [
        [0, 1],
        [120, 0.7],
      ]) {
        const k = (t - 100 - d) / 720;
        if (k > 0 && k < 1) {
          g.globalAlpha = (1 - k) ** 2 * 0.8 * s;
          g.lineWidth = 2 + 10 * (1 - k);
          g.strokeStyle = "#a9d4ff";
          g.beginPath();
          g.arc(cx, cy, 30 + (1 - (1 - k) ** 3) * W * 0.95, 0, Math.PI * 2);
          g.stroke();
        }
      }
      for (const p of sparks) {
        if ((p.life -= dt) <= 0) continue;
        p.vx *= 1 - 1.5 * dt;
        p.vy = p.vy * (1 - 1.5 * dt) + 520 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.a += p.va * dt;
        g.globalAlpha = Math.min(1, p.life * 2.2);
        if (p.tile) {
          // A pyramid tile from the logo's wall: four faces, lit from above.
          g.save();
          g.translate(p.x, p.y);
          g.rotate(p.a);
          g.fillStyle = p.hue;
          g.fillRect(-p.r, -p.r, p.r * 2, p.r * 2);
          g.fillStyle = "rgb(255 255 255/.4)";
          g.beginPath();
          g.moveTo(-p.r, -p.r);
          g.lineTo(0, 0);
          g.lineTo(p.r, -p.r);
          g.fill();
          g.fillStyle = "rgb(0 0 0/.35)";
          g.beginPath();
          g.moveTo(-p.r, p.r);
          g.lineTo(0, 0);
          g.lineTo(p.r, p.r);
          g.fill();
          g.restore();
        } else {
          g.strokeStyle = p.hue;
          g.lineWidth = p.r;
          g.beginPath();
          g.moveTo(p.x, p.y);
          g.lineTo(p.x - p.vx * 0.028, p.y - p.vy * 0.028);
          g.stroke();
        }
      }
      g.globalAlpha = 1;
    }
    if (t > 430 && t < LENGTH) {
      arcs = arcs.filter((x) => x.until > t);
      if (arcs.length < 3 && Math.random() < 0.3) {
        const a = edge();
        arcs.push({
          pts: jag(
            a,
            { x: a.x + rnd(-90, 90), y: a.y + rnd(-90, 90) },
            0.22,
            4,
          ),
          until: t + rnd(60, 150),
        });
      }
      const fade = Math.min(1, (LENGTH - t) / 400);
      for (const x of arcs) line(x.pts, 1.3, fade * rnd(0.55, 1));
    }
    if (t < LENGTH) raf = requestAnimationFrame(frame);
    else onEnd();
  };
  raf = requestAnimationFrame(frame);
  return () => {
    cancelAnimationFrame(raf);
    wrap.remove();
  };
}
