import type { Front, FrontKind } from "@/lib/systems/core";
import { type HudCtx, alpha } from "../video/clip";
import { mix } from "../video/skyart";
import { type Win, clamp, glow, pill, tag } from "./art";
import { type At, type Spot, type Target, away } from "./chaseKit";

/** What the chase map draws over the live map: fronts, the storms' path, range rings, name flags. */
type P = [number, number];
const hit = (a: Win, b: Win, m = 0) =>
  a.x < b.x + b.w + m &&
  b.x < a.x + a.w + m &&
  a.y < b.y + b.h + m &&
  b.y < a.y + a.h + m;
const inside = (b: Win, x: number, y: number, m = 0) =>
  x > b.x - m && x < b.x + b.w + m && y > b.y - m && y < b.y + b.h + m;

/** A front's coded points as a smooth line (Catmull-Rom), the way an analyst draws it. */
export function smooth(raw: P[]): P[] {
  const q = raw.filter(
    (p, i) => !i || p[0] !== raw[i - 1][0] || p[1] !== raw[i - 1][1],
  );
  if (q.length < 3) return q;
  const cr = (a: number, b: number, c: number, d: number, t: number) =>
    0.5 *
    (2 * b +
      (c - a) * t +
      (2 * a - 5 * b + 4 * c - d) * t * t +
      (3 * b - a - 3 * c + d) * t * t * t);
  const out: P[] = [];
  for (let i = 0; i < q.length - 1; i++) {
    const [a, b, c, d] = [
      q[i - 1] ?? q[i],
      q[i],
      q[i + 1],
      q[i + 2] ?? q[i + 1],
    ];
    for (let k = 0; k < 8; k++)
      out.push([
        cr(a[0], b[0], c[0], d[0], k / 8),
        cr(a[1], b[1], c[1], d[1], k / 8),
      ]);
  }
  out.push(q[q.length - 1]);
  return out;
}

export const FRONT_NAME: Record<FrontKind, string> = {
  COLD: "Cold front",
  WARM: "Warm front",
  STNRY: "Stationary front",
  OCFNT: "Occluded front",
  TROF: "Trough",
  DRYLINE: "Dryline",
};

/**
 * One front with its marks. WPC lists the points so the marks sit on the left going along: blue
 * triangles for cold air pushing, red half circles for warm, both for a stationary front (one kind
 * on each side), open scallops for a dryline, dashes for a trough.
 */
export function front(
  h: HudCtx,
  f: Front,
  at: At,
  color: (k: FrontKind) => string,
  view: Win,
) {
  const { g, u } = h;
  const pts = f.pts.map(at);
  if (!pts.some(([x, y]) => inside(view, x, y, 80 * u))) return;
  const c = color(f.kind);
  const trace = () => {
    g.beginPath();
    pts.forEach(([x, y], i) => g[i ? "lineTo" : "moveTo"](x, y));
  };
  g.save();
  g.lineJoin = "round";
  g.lineCap = "round";
  const low = f.kind === "TROF";
  if (low) g.setLineDash([13 * u, 11 * u]);
  for (const [col, lw] of [
    ["rgba(3,5,12,0.72)", low ? 7 : 10],
    [c, low ? 3.2 : 5],
  ] as [string, number][]) {
    trace();
    g.strokeStyle = col;
    g.lineWidth = lw * u;
    if (col === c && !low) {
      g.shadowColor = c;
      g.shadowBlur = 16 * u;
    }
    g.stroke();
    g.shadowBlur = 0;
  }
  g.setLineDash([]);
  if (!low) {
    const dry = f.kind === "DRYLINE";
    const gap = (dry ? 27 : 74) * u;
    let next = gap * 0.6;
    let gone = 0;
    let n = 0;
    for (let i = 1; i < pts.length; i++) {
      const [ax, ay] = pts[i - 1];
      const [bx, by] = pts[i];
      const len = Math.hypot(bx - ax, by - ay);
      if (!len) continue;
      const dx = (bx - ax) / len;
      const dy = (by - ay) / len;
      while (next <= gone + len) {
        const k = (next - gone) / len;
        const x = ax + (bx - ax) * k;
        const y = ay + (by - ay) * k;
        const cold =
          f.kind === "COLD" ||
          ((f.kind === "STNRY" || f.kind === "OCFNT") && n % 2 === 0);
        // Left of the way the line runs; a stationary front's cold marks go on the right.
        const s = f.kind === "STNRY" && cold ? -1 : 1;
        const [lx, ly] = [dy * s, -dx * s];
        const r = 13 * u;
        g.beginPath();
        if (dry) {
          const a = Math.atan2(ly, lx);
          g.arc(x, y, 11 * u, a - Math.PI / 2, a + Math.PI / 2);
          g.strokeStyle = "rgba(3,5,12,0.7)";
          g.lineWidth = 7 * u;
          g.stroke();
          g.strokeStyle = c;
          g.lineWidth = 3.6 * u;
          g.stroke();
        } else {
          if (cold) {
            g.moveTo(x - dx * r, y - dy * r);
            g.lineTo(x + lx * r * 1.55, y + ly * r * 1.55);
            g.lineTo(x + dx * r, y + dy * r);
          } else {
            const a = Math.atan2(ly, lx);
            g.arc(x, y, r, a - Math.PI / 2, a + Math.PI / 2);
          }
          g.closePath();
          g.fillStyle = f.kind === "STNRY" ? color(cold ? "COLD" : "WARM") : c;
          g.strokeStyle = "rgba(3,5,12,0.75)";
          g.lineWidth = 3 * u;
          g.stroke();
          g.fill();
        }
        n++;
        next += gap;
      }
      gone += len;
    }
  }
  g.restore();
}

/** A pressure center: H or L with its millibars. */
export function center(
  h: HudCtx,
  c: { kind: "H" | "L"; mb: number },
  [x, y]: P,
  color: string,
) {
  const { u } = h;
  glow(h.g, x, y - 14 * u, 46 * u, color, 0.34);
  tag(h, c.kind, x, y, {
    size: 58,
    face: "display",
    align: "center",
    color,
    space: 0,
  });
  tag(h, String(c.mb), x, y + 22 * u, {
    size: 17,
    align: "center",
    color: mix(color, "#ffffff", 0.45),
    space: 0.5,
  });
}

/** Half the width (miles) of the path storms could take, `mi` miles out. */
export const spread = (mi: number) => 9 + mi * 0.15;

/** Where storms from a target would go: a widening path with a mark for every hour. */
export function path(
  h: HudCtx,
  t: Target,
  at: At,
  color: string,
  hours: number,
) {
  if (!t.motion || t.motion.mph < 8) return;
  const { g, u, sec } = h;
  const { mph, to } = t.motion;
  const end = mph * hours;
  const side = (mi: number, s: number) => {
    const [lon, lat] = away(t, to, mi);
    return at(away({ lon, lat }, to + 90, spread(mi) * s));
  };
  const steps = Array.from({ length: 13 }, (_, i) => (end * i) / 12);
  const p0 = at([t.lon, t.lat]);
  const p1 = at(away(t, to, end));
  g.save();
  g.lineJoin = "round";
  g.beginPath();
  steps.forEach((d, i) => g[i ? "lineTo" : "moveTo"](...side(d, -1)));
  [...steps].reverse().forEach((d) => g.lineTo(...side(d, 1)));
  g.closePath();
  const gr = g.createLinearGradient(...p0, ...p1);
  gr.addColorStop(0, alpha(color, 0.62));
  gr.addColorStop(0.55, alpha(color, 0.34));
  gr.addColorStop(1, alpha(color, 0.06));
  g.fillStyle = gr;
  g.fill();
  g.save();
  g.clip();
  // Chevrons run along it at the storms' own pace.
  const N = 9;
  for (let i = 0; i < N; i++) {
    const k = ((i + sec * 0.42) % N) / N;
    const d = end * k;
    const tip = at(away(t, to, Math.min(end, d + end * 0.045)));
    g.beginPath();
    g.moveTo(...side(d, -0.62));
    g.lineTo(...tip);
    g.lineTo(...side(d, 0.62));
    g.strokeStyle = `rgba(255,255,255,${(0.5 * Math.sin(Math.PI * k)).toFixed(3)})`;
    g.lineWidth = 4 * u;
    g.stroke();
  }
  g.restore();
  for (const s of [-1, 1]) {
    g.beginPath();
    steps.forEach((d, i) => g[i ? "lineTo" : "moveTo"](...side(d, s)));
    const e = g.createLinearGradient(...p0, ...p1);
    e.addColorStop(0, alpha(mix(color, "#ffffff", 0.35), 0.95));
    e.addColorStop(1, alpha(color, 0.12));
    g.strokeStyle = e;
    g.lineWidth = 2.6 * u;
    g.stroke();
  }
  for (let k = 1; k <= hours; k++) {
    g.beginPath();
    g.moveTo(...side(mph * k, -1));
    g.lineTo(...side(mph * k, 1));
    g.strokeStyle = "rgba(3,5,12,0.7)";
    g.lineWidth = 7 * u;
    g.stroke();
    g.strokeStyle = "rgba(255,255,255,0.92)";
    g.lineWidth = 3 * u;
    g.stroke();
  }
  g.restore();
}

/** Which way a town's name leans off its dot, the same way on the map and in the drawing. */
export const leanOf = (to: number, off: number): P => {
  const a = ((to + 90) * Math.PI) / 180;
  const s = off < 0 ? -1 : 1;
  return [Math.sin(a) * s, -Math.cos(a) * s];
};

/** A town in the path: a dot, its name and when storms would get there. */
export function town(
  h: HudCtx,
  [x, y]: P,
  o: { name: string; time: string; lean: P },
  view: Win,
  taken: Win[],
) {
  const { g, u } = h;
  if (!inside(view, x, y) || taken.some((q) => inside(q, x, y, 4 * u))) return;
  g.beginPath();
  g.arc(x, y, 8 * u, 0, 7);
  g.fillStyle = "#ffffff";
  g.fill();
  g.lineWidth = 4 * u;
  g.strokeStyle = "#050812";
  g.stroke();
  taken.push({ x: x - 10 * u, y: y - 10 * u, w: 20 * u, h: 20 * u });
  const name = o.name.toUpperCase();
  g.save();
  g.font = `800 ${23 * u}px ${h.font.display}`;
  const wide = g.measureText(name).width * 1.05;
  g.restore();
  const w = Math.max(wide, 84 * u);
  for (const s of [1, -1]) {
    const [dx, dy] = [o.lean[0] * s, o.lean[1] * s];
    const flat = Math.abs(dx) > 0.42;
    const b: Win = {
      x: flat ? (dx > 0 ? x + 16 * u : x - 16 * u - w) : x - w / 2,
      y: flat ? y - 23 * u : dy > 0 ? y + 14 * u : y - 60 * u,
      w,
      h: 46 * u,
    };
    if (
      !inside(view, b.x, b.y) ||
      !inside(view, b.x + b.w, b.y + b.h) ||
      taken.some((q) => hit(q, b, 2 * u))
    )
      continue;
    const align = flat ? (dx > 0 ? "left" : "right") : "center";
    const tx = align === "left" ? b.x : align === "right" ? b.x + w : x;
    tag(h, name, tx, b.y + 21 * u, { size: 23, face: "display", align });
    tag(h, o.time, tx, b.y + 41 * u, {
      size: 17,
      align,
      color: "#ffe9b0",
      space: 0.4,
    });
    taken.push(b);
    return;
  }
}

/** The clock time at each hour mark, on whichever side of the path is clear. */
export function pathTimes(
  h: HudCtx,
  t: Target,
  at: At,
  label: (hour: number) => string,
  hours: number,
  view: Win,
  taken: Win[],
) {
  if (!t.motion || t.motion.mph < 8) return;
  const { u } = h;
  const { mph, to } = t.motion;
  for (let k = 1; k <= hours; k++) {
    const d = mph * k;
    const [lon, lat] = away(t, to, d);
    for (const s of [1, -1]) {
      const [x, y] = at(away({ lon, lat }, to + 90, (spread(d) + 9) * s));
      const guess = { x: x - 48 * u, y: y - 19 * u, w: 96 * u, h: 38 * u };
      if (
        !inside(view, guess.x, guess.y) ||
        !inside(view, guess.x + guess.w, guess.y + guess.h) ||
        taken.some((q) => hit(q, guess, 4 * u))
      )
        continue;
      taken.push(pill(h, label(k), x, y, "#ffffff", { size: 21 }));
      break;
    }
  }
}

/** Range rings around a target, with a radar sweep on the main one. */
export function rings(
  h: HudCtx,
  t: Spot,
  at: At,
  color: string,
  miles: number[],
  sweep: boolean,
  taken: Win[],
) {
  const { g, u, sec } = h;
  const far = miles[miles.length - 1];
  if (sweep) {
    const [x, y] = at([t.lon, t.lat]);
    const turn = (sec * 58) % 360;
    g.save();
    g.globalCompositeOperation = "lighter";
    for (let k = 0; k < 24; k++) {
      g.fillStyle = alpha(color, 0.26 * (1 - k / 24) ** 1.7);
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(...at(away(t, turn - k * 3, far)));
      g.lineTo(...at(away(t, turn - (k + 1.15) * 3, far)));
      g.fill();
    }
    g.restore();
  }
  for (const mi of miles) {
    g.beginPath();
    for (let a = 0; a <= 360; a += 6)
      g[a ? "lineTo" : "moveTo"](...at(away(t, a, mi)));
    g.fillStyle = alpha(color, 0.05);
    g.fill();
    g.strokeStyle = "rgba(3,5,12,0.66)";
    g.lineWidth = 6.5 * u;
    g.stroke();
    g.strokeStyle = alpha(color, mi === miles[0] ? 1 : 0.75);
    g.lineWidth = 3 * u;
    g.stroke();
    const [x, y] = at(away(t, 180, mi));
    taken.push({ x: x - 34 * u, y: y - 14 * u, w: 68 * u, h: 28 * u });
    tag(h, `${mi} MI`, x, y + 6 * u, {
      size: 15,
      align: "center",
      color: mix(color, "#ffffff", 0.55),
      space: 0.6,
    });
  }
}

/** How far above its mark a name flag stands. */
const TALL = 132;

/** A target's beam and pulse on the ground. */
export function beam(h: HudCtx, n: number, [x, y]: P, c: string) {
  const { g, u, sec } = h;
  const tall = TALL * u;
  g.save();
  g.globalCompositeOperation = "lighter";
  const lit = g.createLinearGradient(0, y - tall, 0, y);
  lit.addColorStop(0, alpha(c, 0.1));
  lit.addColorStop(1, alpha(c, 0.95));
  g.fillStyle = lit;
  g.beginPath();
  g.moveTo(x - 4 * u, y);
  g.lineTo(x - 13 * u, y - tall);
  g.lineTo(x + 13 * u, y - tall);
  g.lineTo(x + 4 * u, y);
  g.fill();
  for (const o of [0, 0.5]) {
    const wave = (sec * 0.6 + n * 0.3 + o) % 1;
    g.strokeStyle = alpha(c, 0.9 * (1 - wave));
    g.lineWidth = 3.4 * u;
    g.beginPath();
    g.ellipse(x, y, 58 * u * wave, 38 * u * wave, 0, 0, 7);
    g.stroke();
  }
  g.restore();
  glow(g, x, y, 40 * u, c, 0.85, 0.62);
  g.fillStyle = "#fff";
  g.beginPath();
  g.arc(x, y, 7 * u, 0, 7);
  g.fill();
}

/** A target's name flag. `lean` (-1 to 1) moves it left or right of its beam. */
export function flag(
  h: HudCtx,
  n: number,
  [x, y]: P,
  o: {
    name: string;
    sub: string;
    color: string;
    lean: number;
    keep: Win;
    taken: Win[];
  },
) {
  const { g, u } = h;
  const c = o.color;
  const tall = TALL * u;
  const name = o.name.toUpperCase();
  g.save();
  g.font = `800 ${34 * u}px ${h.font.display}`;
  const w1 = g.measureText(name).width;
  g.font = `700 ${17.5 * u}px ${h.font.mono}`;
  const w2 = g.measureText(o.sub).width;
  const disc = 52 * u;
  const b: Win = {
    x: 0,
    y: 0,
    w: disc + Math.max(w1, w2) + 46 * u,
    h: 76 * u,
  };
  const flags = o.taken.filter((t) => t.h === b.h);
  b.x = clamp(
    x - b.w * (0.5 - 0.4 * o.lean),
    o.keep.x,
    Math.max(o.keep.x, o.keep.x + o.keep.w - b.w),
  );
  b.y = Math.max(o.keep.y, y - tall - b.h * 0.6);
  // A flag that would cover the other goes over it, or under its own mark when that is off the map.
  const over = flags.find((t) => hit(t, b, 6 * u));
  if (over) {
    const up = over.y - b.h - 10 * u;
    b.y = up > o.keep.y ? up : y + 34 * u;
  }
  g.beginPath();
  g.roundRect(b.x, b.y, b.w, b.h, 20 * u);
  const face = g.createLinearGradient(0, b.y, 0, b.y + b.h);
  face.addColorStop(0, "rgba(16,22,38,0.94)");
  face.addColorStop(1, "rgba(5,8,17,0.94)");
  g.fillStyle = face;
  g.shadowColor = alpha(c, 0.85);
  g.shadowBlur = 26 * u;
  g.fill();
  g.shadowBlur = 0;
  g.lineWidth = 2.2 * u;
  g.strokeStyle = alpha(mix(c, "#ffffff", 0.2), 0.95);
  g.stroke();
  const cx = b.x + 14 * u + disc / 2;
  const cy = b.y + b.h / 2;
  g.beginPath();
  g.arc(cx, cy, disc / 2, 0, 7);
  g.fillStyle = c;
  g.fill();
  g.fillStyle = "#05070d";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.font = `800 ${36 * u}px ${h.font.display}`;
  g.fillText(String(n), cx, cy + 2 * u);
  g.textAlign = "left";
  g.textBaseline = "alphabetic";
  g.fillStyle = "#ffffff";
  g.font = `800 ${34 * u}px ${h.font.display}`;
  g.fillText(name, cx + disc / 2 + 13 * u, b.y + 37 * u);
  g.fillStyle = mix(c, "#ffffff", 0.45);
  g.font = `700 ${17.5 * u}px ${h.font.mono}`;
  g.fillText(o.sub, cx + disc / 2 + 13 * u, b.y + 62 * u);
  g.restore();
  o.taken.push(b);
}
