import { alpha, rr, type HudCtx } from "@/features/tv/scenes/video/clip";
import { clamp01, mi, type Film } from "@/lib/chasefilm/story";
import { fitType, niceTitle, type Lay, type Look } from "./hud";

/**
 * The screen a chase film loads behind (W15): a radar dish turning over the day's own route, which
 * draws itself as the scans and the map come in. Every number on it is real.
 */
export type LoadState = {
  /** 0 to 1 in all. */
  p: number;
  /** Radar scans in, and wanted. */
  have: number;
  want: number;
  /** 0 to 1 of the map along the camera's way. */
  map: number;
  /** The radar archive is not answering. */
  trouble: boolean;
  /** The picture the film stopped on, when something more has to load midway. */
  shot: HTMLCanvasElement | null;
  /** Seconds since this screen came up. */
  t: number;
};

const TAU = Math.PI * 2;
const BACK = "#05070d";
const WARN = "#ff9a84";

type Drawn = {
  /** The route, x and y pairs, -1 to 1 across the dish. */
  way: Float32Array;
  torn: { x: number; y: number; ef: string; at: number }[];
};
const kept = new WeakMap<Film, Drawn>();

function drawnOf(f: Film): Drawn {
  const hit = kept.get(f);
  if (hit) return hit;
  let [s, w, n, e] = [90, 180, -90, -180];
  for (let i = 0; i < f.n; i++) {
    s = Math.min(s, f.lat[i]);
    n = Math.max(n, f.lat[i]);
    w = Math.min(w, f.lon[i]);
    e = Math.max(e, f.lon[i]);
  }
  const la = (s + n) / 2;
  const lo = (w + e) / 2;
  const c = Math.cos((la * Math.PI) / 180);
  let far = 0.01;
  for (let i = 0; i < f.n; i++)
    far = Math.max(far, Math.hypot((f.lon[i] - lo) * c, f.lat[i] - la));
  const x = (lon: number) => ((lon - lo) * c) / far;
  const y = (lat: number) => -(lat - la) / far;
  const step = Math.max(1, Math.floor(f.n / 480));
  const way: number[] = [];
  for (let i = 0; i < f.n; i += step) way.push(x(f.lon[i]), y(f.lat[i]));
  way.push(x(f.lon[f.n - 1]), y(f.lat[f.n - 1]));
  const torn = f.torn
    .filter((t) => t.start >= f.from && t.start <= f.to)
    .map((t) => {
      const [lon, lat] = t.coords[0];
      // Where along the drive it was nearest: it lights up as the line gets there.
      let at = 0;
      let best = 1e9;
      for (let i = 0; i < f.n; i += step) {
        const d = mi(f.lat[i], f.lon[i], lat, lon);
        if (d < best) {
          best = d;
          at = i / f.n;
        }
      }
      return { x: x(lon), y: y(lat), ef: t.ef, at };
    })
    .filter((t) => Math.hypot(t.x, t.y) < 1.12);
  const out = { way: new Float32Array(way), torn };
  kept.set(f, out);
  return out;
}

function text(
  h: HudCtx,
  s: string,
  x: number,
  y: number,
  size: number,
  color: string,
  o: {
    align?: CanvasTextAlign;
    weight?: number;
    space?: number;
    max?: number;
    display?: boolean;
  } = {},
) {
  const { g, u } = h;
  const fam = o.display ? h.font.display : h.font.body;
  g.letterSpacing = "0px";
  if (o.max) fitType(h, s, size, o.max, o.weight ?? 600, fam);
  else g.font = `${o.weight ?? 600} ${size * u}px ${fam}`;
  g.letterSpacing = `${(o.space ?? 0) * u}px`;
  g.textAlign = o.align ?? "left";
  g.fillStyle = color;
  g.fillText(s, x, y);
  g.letterSpacing = "0px";
}

/** One line of what is loading: its name, how far it is, and a bar. */
function row(
  h: HudCtx,
  name: string,
  far: string,
  p: number,
  x: number,
  y: number,
  w: number,
  color: string,
) {
  const { g, u } = h;
  text(h, name, x, y, 31, h.ink);
  text(h, far, x + w, y, 31, h.ink, { align: "right", weight: 700 });
  const b = y + 17 * u;
  rr(g, x, b, w, 9 * u, 4.5 * u);
  g.fillStyle = "rgba(255,255,255,0.13)";
  g.fill();
  if (p > 0) {
    rr(g, x, b, Math.max(9 * u, w * clamp01(p)), 9 * u, 4.5 * u);
    g.fillStyle = color;
    g.fill();
  }
}

function dish(
  h: HudCtx,
  f: Film,
  look: Look,
  s: LoadState,
  cx: number,
  cy: number,
  R: number,
  calm: boolean,
) {
  const { g, u } = h;
  const d = drawnOf(f);
  g.save();
  g.lineWidth = 1.5 * u;
  for (const k of [1, 0.68, 0.36]) {
    g.strokeStyle = `rgba(255,255,255,${k === 1 ? 0.2 : 0.09})`;
    g.beginPath();
    g.arc(cx, cy, R * k, 0, TAU);
    g.stroke();
  }
  g.strokeStyle = "rgba(255,255,255,0.07)";
  g.beginPath();
  g.moveTo(cx - R, cy);
  g.lineTo(cx + R, cy);
  g.moveTo(cx, cy - R);
  g.lineTo(cx, cy + R);
  g.stroke();
  // The dish turns: one sweep in under three seconds.
  if (!calm) {
    const a = (s.t / 2.8) * TAU;
    const beam = g.createConicGradient(a, cx, cy);
    beam.addColorStop(0, alpha(look.route, 0));
    beam.addColorStop(0.76, alpha(look.route, 0));
    beam.addColorStop(0.995, alpha(look.route, 0.3));
    beam.addColorStop(1, alpha(look.route, 0));
    g.fillStyle = beam;
    g.beginPath();
    g.arc(cx, cy, R, 0, TAU);
    g.fill();
  }
  // The day's drive: all of it faint, and as much of it bright as is loaded.
  const { way } = d;
  const n = way.length / 2;
  const k = R * 0.82;
  g.lineJoin = "round";
  g.lineCap = "round";
  const line = (to: number) => {
    g.beginPath();
    for (let i = 0; i < to; i++) {
      const x = cx + way[i * 2] * k;
      const y = cy + way[i * 2 + 1] * k;
      if (i) g.lineTo(x, y);
      else g.moveTo(x, y);
    }
    g.stroke();
  };
  g.strokeStyle = "rgba(255,255,255,0.2)";
  g.lineWidth = 3 * u;
  line(n);
  const at = Math.max(1, Math.round(clamp01(s.p) * (n - 1)) + 1);
  g.strokeStyle = look.route;
  g.lineWidth = 6 * u;
  g.shadowColor = look.route;
  g.shadowBlur = 14 * u;
  line(at);
  g.shadowBlur = 0;
  for (const t of d.torn) {
    const on = s.p >= t.at;
    const x = cx + t.x * k;
    const y = cy + t.y * k;
    const r = 11 * u;
    g.globalAlpha = on ? 1 : 0.22;
    g.fillStyle = look.ef[t.ef] ?? "#fff";
    g.strokeStyle = BACK;
    g.lineWidth = 3 * u;
    g.beginPath();
    g.moveTo(x - r, y - r * 0.9);
    g.lineTo(x + r, y - r * 0.9);
    g.lineTo(x, y + r);
    g.closePath();
    g.stroke();
    g.fill();
  }
  g.globalAlpha = 1;
  g.fillStyle = "#fff";
  g.beginPath();
  g.arc(
    cx + way[(at - 1) * 2] * k,
    cy + way[(at - 1) * 2 + 1] * k,
    8 * u,
    0,
    TAU,
  );
  g.fill();
  // How far it all is, round the rim.
  g.lineWidth = 10 * u;
  g.strokeStyle = "rgba(255,255,255,0.1)";
  g.beginPath();
  g.arc(cx, cy, R + 20 * u, 0, TAU);
  g.stroke();
  g.strokeStyle = look.gold;
  g.beginPath();
  g.arc(cx, cy, R + 20 * u, -TAU / 4, -TAU / 4 + TAU * clamp01(s.p));
  g.stroke();
  g.restore();
}

export function loader(
  h: HudCtx,
  L: Lay,
  f: Film,
  look: Look,
  s: LoadState,
  k: number,
) {
  if (k <= 0) return;
  const { g, w, h: H, u } = h;
  const calm =
    typeof matchMedia !== "undefined" &&
    matchMedia("(prefers-reduced-motion: reduce)").matches;
  const pct = `${Math.floor(clamp01(s.p) * 100)}%`;
  const scans = s.want ? `${s.have} of ${s.want}` : "Finding them";
  const heard = s.want ? s.have / s.want : 0;
  const mapped = `${Math.floor(clamp01(s.map) * 100)}%`;
  const off = typeof navigator !== "undefined" && navigator.onLine === false;
  const note = off
    ? "This device is offline. It goes on by itself once it is back."
    : s.trouble
      ? "The radar archive is not answering. Asking again until it does."
      : s.p >= 1
        ? "Starting"
        : "It starts by itself once all of it is in.";
  const odd = off || s.trouble;
  g.save();
  g.globalAlpha = k;

  if (s.shot) {
    // Midway: the picture it stopped on, dimmed, and what is still coming.
    g.drawImage(s.shot, 0, 0, w, H);
    g.fillStyle = "rgba(4,6,12,0.66)";
    g.fillRect(0, 0, w, H);
    const cw = Math.min(w - 2 * L.x0, 720 * u);
    const ch = 430 * u;
    const x = (w - cw) / 2;
    const y = (H - ch) / 2;
    rr(g, x, y, cw, ch, 28 * u);
    g.fillStyle = "rgba(5,8,15,0.9)";
    g.fill();
    g.lineWidth = 1.5 * u;
    g.strokeStyle = "rgba(255,255,255,0.16)";
    g.stroke();
    const p = 44 * u;
    text(h, "Loading", x + p, y + 88 * u, 54, h.ink, {
      weight: 700,
      display: true,
    });
    text(h, pct, x + cw - p, y + 92 * u, 74, look.gold, {
      align: "right",
      weight: 800,
      display: true,
    });
    row(
      h,
      "Radar scans",
      scans,
      heard,
      x + p,
      y + 178 * u,
      cw - 2 * p,
      look.route,
    );
    row(h, "Map", mapped, s.map, x + p, y + 270 * u, cw - 2 * p, look.route);
    text(h, note, x + p, y + 366 * u, 27, odd ? WARN : h.ink, {
      weight: 500,
      max: cw - 2 * p,
    });
    g.restore();
    return;
  }

  g.fillStyle = BACK;
  g.fillRect(0, 0, w, H);
  const wide = L.shape === "wide";
  const R =
    (L.shape === "square" ? 208 : L.shape === "tall" ? 318 : 272) *
    u *
    (wide ? 1.16 : 1);
  const cx = wide ? w * 0.27 : w / 2;
  const cy = wide
    ? H / 2
    : L.shape === "square"
      ? H * 0.44
      : L.shape === "tall"
        ? H * 0.42
        : H * 0.42;
  const glow = g.createRadialGradient(cx, cy, 0, cx, cy, R * 2.1);
  glow.addColorStop(0, alpha(look.route, 0.13));
  glow.addColorStop(1, alpha(look.route, 0));
  g.fillStyle = glow;
  g.fillRect(0, 0, w, H);
  dish(h, f, look, s, cx, cy, R, calm);

  const x = wide ? w * 0.53 : L.x0 + 60 * u;
  const cw = wide ? w - x - L.x0 : w - 2 * x;
  const mid = wide ? x : w / 2;
  const align = wide ? "left" : "center";
  const day = new Date(`${f.chase.day}T12:00:00Z`).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
  const top = wide
    ? H / 2 - 250 * u
    : Math.max(L.y0 + 40 * u, cy - R - 178 * u);
  text(h, `Storm chase replay, ${day}`, mid, top, 30, look.gold, {
    align,
    weight: 600,
    max: cw,
  });
  text(h, niceTitle(f.chase.title), mid, top + 74 * u, 78, h.ink, {
    align,
    weight: 800,
    display: true,
    max: wide ? cw : w - 2 * L.x0,
  });
  const low = wide
    ? top + 210 * u
    : cy + R + (L.shape === "square" ? 128 : 168) * u;
  text(h, pct, mid, low, wide || L.shape === "square" ? 104 : 128, h.ink, {
    align,
    weight: 800,
    display: true,
  });
  const gap = (L.shape === "square" ? 78 : 92) * u;
  const y = low + (L.shape === "square" ? 64 : 82) * u;
  row(h, "Radar scans", scans, heard, x, y, cw, look.route);
  row(h, "Map", mapped, s.map, x, y + gap, cw, look.route);
  text(h, note, mid, y + gap * 2, 28, odd ? WARN : h.ink, {
    align,
    weight: 500,
    max: cw,
  });
  g.restore();
}
