import type { HerCard, HerDay, Sky } from "@/lib/brief/her";

/**
 * Owner W1: Andrea's morning card, drawn on a canvas at 1080 × 1350 (the shape texts show best).
 * `sec` is the clip's clock: the first ~3.4 s build the card (numbers count up, the temperature
 * line draws, rings fill, the week rises in), then the sky keeps moving (rain, snow, lightning,
 * sun rays). The picture is the same drawing with everything built.
 */
export const W = 1080;
export const H = 1350;
export const CLIP_SECS = 7;
const INTRO = 3.4;

type Pal = Record<string, string>;
const FONT = `system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`;
const f = (w: number, px: number) => `${w} ${px}px ${FONT}`;
const clamp = (v: number) => Math.max(0, Math.min(1, v));
const ease = (t: number) => 1 - Math.pow(1 - clamp(t), 3);
const back = (t: number) => {
  const c = 1.6,
    u = clamp(t) - 1;
  return 1 + (c + 1) * u * u * u + c * u * u;
};
/** Progress of a part that starts at `a` seconds and takes `d`. */
const part = (sec: number, a: number, d: number) => ease((sec - a) / d);
const hexA = (hex: string, a: number) =>
  `${hex}${Math.round(clamp(a) * 255)
    .toString(16)
    .padStart(2, "0")}`;
/** A seeded random, so the rain and snow fall the same way every time. */
const rnd = (i: number) => {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

function skyColor(sky: Sky, p: Pal) {
  return sky === "storm"
    ? p.storm
    : sky === "rain"
      ? p.rain
      : sky === "snow"
        ? p.snow
        : sky === "sun"
          ? p.sun
          : p.cloud;
}

/** Temperature → a color between cold and warm (30°F and below cold, 85°F and above warm). */
function tempColor(t: number, p: Pal) {
  const k = clamp((t - 30) / 55);
  const a = parseInt(p.cold.slice(1), 16),
    b = parseInt(p.warm.slice(1), 16);
  const ch = (s: number) =>
    Math.round(((a >> s) & 255) * (1 - k) + ((b >> s) & 255) * k);
  return `#${[16, 8, 0].map((s) => ch(s).toString(16).padStart(2, "0")).join("")}`;
}

function rr(
  x: CanvasRenderingContext2D,
  X: number,
  Y: number,
  w: number,
  h: number,
  r: number,
) {
  x.beginPath();
  x.roundRect(X, Y, w, h, r);
}

/** A small weather icon (sun, cloud, rain, storm, snow, moon), `s` px tall, gently animated. */
function icon(
  x: CanvasRenderingContext2D,
  sky: Sky,
  cx: number,
  cy: number,
  s: number,
  c: string,
  sec: number,
  p: Pal,
) {
  x.save();
  x.translate(cx, cy);
  x.lineCap = "round";
  x.lineJoin = "round";
  const base = x.globalAlpha; // icons fade with whatever holds them
  const k = s / 100;
  x.scale(k, k);
  const cloud = (dx: number, dy: number, col: string, fill = "#0d1628") => {
    x.save();
    x.translate(dx, dy);
    const pth = new Path2D(
      "M-38 22h70a22 22 0 0 0 3-43.8A30 30 0 0 0-23-27a21 21 0 0 0-15 49z",
    );
    x.fillStyle = fill;
    x.fill(pth);
    x.shadowColor = col;
    x.shadowBlur = 18;
    x.strokeStyle = col;
    x.lineWidth = 6;
    x.stroke(pth);
    x.restore();
  };
  if (sky === "sun" || sky === "night") {
    if (sky === "sun") {
      x.save();
      x.rotate(sec * 0.35);
      x.strokeStyle = p.sun;
      x.lineWidth = 7;
      x.shadowColor = p.sun;
      x.shadowBlur = 20;
      for (let i = 0; i < 8; i++) {
        x.rotate(Math.PI / 4);
        x.beginPath();
        x.moveTo(0, -44);
        x.lineTo(0, -58);
        x.stroke();
      }
      x.restore();
      x.beginPath();
      x.arc(0, 0, 30, 0, Math.PI * 2);
      x.fillStyle = p.sun;
      x.shadowColor = p.sun;
      x.shadowBlur = 36;
      x.fill();
    } else {
      x.beginPath();
      x.arc(0, 0, 34, 0.6, Math.PI * 2 - 0.6 + Math.PI * 0.3);
      x.fillStyle = "#e8eefc";
      x.shadowColor = "#cfe0ff";
      x.shadowBlur = 24;
      x.fill();
    }
  } else {
    if (sky === "cloud") {
      x.save();
      x.globalAlpha = base * 0.9;
      x.translate(18, -20);
      x.beginPath();
      x.arc(0, 0, 22, 0, Math.PI * 2);
      x.fillStyle = p.sun;
      x.shadowColor = p.sun;
      x.shadowBlur = 24;
      x.fill();
      x.restore();
    }
    cloud(0, -8, c);
    if (sky === "rain" || sky === "storm") {
      x.strokeStyle = p.rain;
      x.lineWidth = 6;
      x.shadowColor = p.rain;
      x.shadowBlur = 10;
      for (let i = 0; i < 3; i++) {
        const o = ((sec * 1.4 + i * 0.33) % 1) * 16;
        x.globalAlpha = base * (1 - o / 20);
        x.beginPath();
        x.moveTo(-22 + i * 22, 24 + o);
        x.lineTo(-28 + i * 22, 38 + o);
        x.stroke();
      }
      x.globalAlpha = base;
    }
    if (sky === "storm") {
      const flash = Math.sin(sec * 5) > 0.75 ? 1 : 0.75;
      x.fillStyle = "#ffe066";
      x.shadowColor = "#ffe066";
      x.shadowBlur = 26 * flash;
      x.globalAlpha = base * flash;
      x.fill(new Path2D("M6 2L-12 34h14l-8 26 24-36H4l10-22z"));
      x.globalAlpha = base;
    }
    if (sky === "snow") {
      x.fillStyle = p.snow;
      x.shadowColor = p.snow;
      x.shadowBlur = 8;
      for (let i = 0; i < 3; i++) {
        const o = ((sec * 0.6 + i * 0.33) % 1) * 18;
        x.beginPath();
        x.arc(-22 + i * 22, 30 + o, 5, 0, Math.PI * 2);
        x.fill();
      }
    }
  }
  x.restore();
}

/** The sky behind everything: a glow in the day's color and falling rain, snow or flashes. */
function backdrop(
  x: CanvasRenderingContext2D,
  d: HerCard,
  sec: number,
  p: Pal,
) {
  const g = x.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, "#160a1e");
  g.addColorStop(0.55, "#0b0714");
  g.addColorStop(1, "#05040a");
  x.fillStyle = g;
  x.fillRect(0, 0, W, H);
  const c = p.accent;
  // Steady glow: a breathing gradient bands into rings in a GIF.
  const breathe = 1;
  const r1 = x.createRadialGradient(W * 0.82, 120, 10, W * 0.82, 120, 760);
  r1.addColorStop(0, hexA(c, 0.34 * breathe));
  r1.addColorStop(1, hexA(c, 0));
  x.fillStyle = r1;
  x.fillRect(0, 0, W, H);
  const r2 = x.createRadialGradient(80, H - 80, 10, 80, H - 80, 700);
  r2.addColorStop(0, hexA(p.accent, 0.16));
  r2.addColorStop(1, hexA(p.accent, 0));
  x.fillStyle = r2;
  x.fillRect(0, 0, W, H);
  const sky = d.today.sky;
  if (sky === "rain" || sky === "storm") {
    x.strokeStyle = hexA(p.rain, 0.22);
    x.lineWidth = 2;
    for (let i = 0; i < 70; i++) {
      const sp = 900 + rnd(i) * 500,
        y = ((rnd(i + 99) * H + sec * sp) % (H + 120)) - 60,
        xx = rnd(i + 7) * (W + 200) - 100 - y * 0.18;
      x.beginPath();
      x.moveTo(xx, y);
      x.lineTo(xx - 9, y + 38);
      x.stroke();
    }
  }
  if (sky === "storm") {
    const ph = (sec % 3.1) / 3.1;
    if (ph > 0.62 && ph < 0.7) {
      x.fillStyle = hexA("#d8c8ff", 0.16 * (1 - Math.abs(ph - 0.66) / 0.04));
      x.fillRect(0, 0, W, H);
    }
  }
  if (sky === "snow") {
    x.fillStyle = hexA(p.snow, 0.55);
    for (let i = 0; i < 60; i++) {
      const y = ((rnd(i) * H + sec * (60 + rnd(i + 3) * 70)) % (H + 20)) - 10,
        xx = rnd(i + 5) * W + Math.sin(sec + i) * 14;
      x.beginPath();
      x.arc(xx, y, 2 + rnd(i + 9) * 3, 0, Math.PI * 2);
      x.fill();
    }
  }
  if (sky === "sun") {
    x.save();
    x.translate(W * 0.82, 120);
    x.rotate(sec * 0.05);
    for (let i = 0; i < 12; i++) {
      x.rotate(Math.PI / 6);
      const gr = x.createLinearGradient(0, 0, 0, 700);
      gr.addColorStop(0, hexA(p.sun, 0.1));
      gr.addColorStop(1, hexA(p.sun, 0));
      x.fillStyle = gr;
      x.beginPath();
      x.moveTo(-26, 0);
      x.lineTo(26, 0);
      x.lineTo(80, 700);
      x.lineTo(-80, 700);
      x.fill();
    }
    x.restore();
  }
}

function panel(
  x: CanvasRenderingContext2D,
  X: number,
  Y: number,
  w: number,
  h: number,
  glow: string,
  a: number,
) {
  x.save();
  x.globalAlpha = a;
  rr(x, X, Y, w, h, 34);
  x.fillStyle = "rgba(24,10,30,0.78)";
  x.fill();
  const g = x.createLinearGradient(X, Y, X + w, Y + h);
  g.addColorStop(0, hexA(glow, 0.7));
  g.addColorStop(0.5, "rgba(255,255,255,0.08)");
  g.addColorStop(1, hexA(glow, 0.35));
  x.strokeStyle = g;
  x.lineWidth = 2;
  x.shadowColor = glow;
  x.shadowBlur = 18;
  x.stroke();
  x.restore();
}

/** A ring gauge: the chance in the middle, its name under it. */
function ring(
  x: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  pct: number,
  label: string,
  sub: string,
  col: string,
  t: number,
  sec: number,
) {
  const R = 70,
    v = pct * t;
  x.save();
  x.lineWidth = 16;
  x.lineCap = "round";
  x.strokeStyle = "rgba(255,255,255,0.07)";
  x.beginPath();
  x.arc(cx, cy, R, 0, Math.PI * 2);
  x.stroke();
  if (v > 0.2) {
    x.strokeStyle = col;
    x.shadowColor = col;
    x.shadowBlur = 22 + 8 * Math.sin(sec * 3);
    x.beginPath();
    x.arc(
      cx,
      cy,
      R,
      -Math.PI / 2,
      -Math.PI / 2 + Math.PI * 2 * Math.max(0.02, v / 100),
    );
    x.stroke();
  }
  x.shadowBlur = 0;
  x.textAlign = "center";
  x.fillStyle = "#ffffff";
  x.font = f(800, 52);
  x.fillText(`${Math.round(v)}%`, cx, cy + 18);
  x.fillStyle = col;
  x.font = f(800, 26);
  x.fillText(label.toUpperCase(), cx, cy + R + 46);
  x.fillStyle = "#8fa0bf";
  x.font = f(600, 22);
  x.fillText(sub, cx, cy + R + 76);
  x.restore();
}

const CAT_WORD: Record<string, string> = {
  TSTM: "Thunderstorms possible",
  MRGL: "Marginal risk · 1 of 5",
  SLGT: "Slight risk · 2 of 5",
  ENH: "Enhanced risk · 3 of 5",
  MDT: "Moderate risk · 4 of 5",
  HIGH: "High risk · 5 of 5",
};

export function drawHer(
  x: CanvasRenderingContext2D,
  d: HerCard,
  sec: number,
  p: Pal,
) {
  x.save();
  backdrop(x, d, sec, p);
  // Owner: hot pink — the frame, glows and headings use the accent; the day's sky only tints the icon.
  const tc = p.accent;

  // Greeting and place.
  const a0 = part(sec, 0, 0.7);
  x.globalAlpha = a0;
  x.textAlign = "left";
  x.fillStyle = tc;
  x.font = f(800, 30);
  x.shadowColor = tc;
  x.shadowBlur = 14;
  x.fillText(
    `GOOD MORNING${d.name ? `, ${d.name.toUpperCase()}` : ""}`,
    72,
    112 - 20 * (1 - a0),
  );
  x.shadowBlur = 0;
  x.fillStyle = "#ffffff";
  x.font = f(800, 64);
  x.fillText(d.place, 72, 186 - 20 * (1 - a0));
  x.fillStyle = "#8fa0bf";
  x.font = f(600, 30);
  x.fillText(
    new Date(`${d.date}T12:00:00Z`).toLocaleDateString("en-US", {
      weekday: "long",
      month: "long",
      day: "numeric",
      timeZone: "UTC",
    }),
    72,
    232,
  );
  x.textAlign = "right";
  x.fillStyle = tc;
  x.font = f(900, 28);
  x.fillText("SSWX", W - 72, 112);
  x.globalAlpha = 1;

  // Today: the high counts up, the icon pops in.
  const a1 = part(sec, 0.35, 1.1);
  panel(x, 48, 266, W - 96, 278, tc, a1);
  x.globalAlpha = a1;
  icon(
    x,
    d.today.sky,
    210,
    404,
    180 * back((sec - 0.35) / 0.9),
    skyColor(d.today.sky, p),
    sec,
    p,
  );
  const hi = d.today.hi ?? 0,
    lo = d.today.lo ?? 0;
  x.textAlign = "left";
  const hg = x.createLinearGradient(0, 330, 0, 440);
  hg.addColorStop(0, "#ffffff");
  hg.addColorStop(1, tc);
  x.fillStyle = hg;
  x.shadowColor = tc;
  x.shadowBlur = 34;
  x.font = f(900, 150);
  x.fillText(`${Math.round(hi * a1)}°`, 360, 440);
  x.shadowBlur = 0;
  const hw = x.measureText(`${Math.round(hi)}°`).width;
  x.fillStyle = tempColor(lo, p);
  x.font = f(700, 64);
  x.fillText(`/ ${Math.round(lo * a1)}°`, 372 + hw, 440);
  x.fillStyle = "#dbe4f5";
  x.font = f(600, 34);
  const short =
    d.today.short.length > 34
      ? `${d.today.short.slice(0, 33)}…`
      : d.today.short;
  x.fillText(short, 364, 496);
  x.fillStyle = "#8fa0bf";
  x.font = f(700, 22);
  x.fillText("HIGH / LOW TODAY", 366, 318);
  x.globalAlpha = 1;

  // Today's temperatures, hour by hour: a glowing line drawn left to right.
  const a2 = part(sec, 0.9, 1.3);
  panel(x, 48, 564, W - 96, 222, tc, Math.min(1, a2 * 2));
  if (d.hours.length > 1) {
    const ts = d.hours.map((h) => h.t),
      mn = Math.min(...ts) - 2,
      mx = Math.max(...ts) + 2;
    const X0 = 104,
      X1 = W - 104,
      Y0 = 654,
      Y1 = 724;
    const px = (i: number) => X0 + ((X1 - X0) * i) / (d.hours.length - 1),
      py = (t: number) => Y1 - ((t - mn) / (mx - mn || 1)) * (Y1 - Y0);
    x.save();
    x.beginPath();
    x.rect(0, 0, X0 + (X1 - X0 + 40) * a2, H);
    x.clip();
    const grad = x.createLinearGradient(X0, 0, X1, 0);
    grad.addColorStop(0, "#ffb8dc");
    grad.addColorStop(1, tc);
    // Rain chance bars under the line.
    d.hours.forEach((h, i) => {
      if (h.pop >= 20) {
        const bh = (h.pop / 100) * 64;
        x.fillStyle = hexA(p.rain, 0.3);
        rr(x, px(i) - 9, Y1 + 30 - bh, 18, bh, 5);
        x.fill();
      }
    });
    const path = new Path2D();
    d.hours.forEach((h, i) => {
      const X = px(i),
        Y = py(h.t);
      if (!i) path.moveTo(X, Y);
      else {
        const pX = px(i - 1),
          pY = py(d.hours[i - 1].t);
        path.bezierCurveTo((pX + X) / 2, pY, (pX + X) / 2, Y, X, Y);
      }
    });
    const fill = new Path2D(path);
    fill.lineTo(X1, Y1 + 30);
    fill.lineTo(X0, Y1 + 30);
    fill.closePath();
    const fg = x.createLinearGradient(0, Y0, 0, Y1 + 30);
    fg.addColorStop(0, hexA(tc, 0.24));
    fg.addColorStop(1, hexA(p.warm, 0));
    x.fillStyle = fg;
    x.fill(fill);
    x.strokeStyle = grad;
    x.lineWidth = 7;
    x.shadowColor = tc;
    x.shadowBlur = 18;
    x.stroke(path);
    x.shadowBlur = 0;
    x.textAlign = "center";
    d.hours.forEach((h, i) => {
      if (i % 3) return;
      const X = px(i),
        Y = py(h.t);
      x.fillStyle = "#ffffff";
      x.beginPath();
      x.arc(X, Y, 7, 0, Math.PI * 2);
      x.fill();
      x.font = f(800, 26);
      x.fillText(`${Math.round(h.t)}°`, X, Y - 18);
      x.fillStyle = "#8fa0bf";
      x.font = f(600, 20);
      x.fillText(h.label, X, Y1 + 54);
      x.fillStyle = "#ffffff";
    });
    x.restore();
  }
  x.textAlign = "left";
  x.fillStyle = "#8fa0bf";
  x.font = f(700, 22);
  x.globalAlpha = Math.min(1, a2 * 2);
  x.fillText("TODAY'S TEMPERATURES", 80, 606);
  x.globalAlpha = 1;

  // Today's chances: rain, storms, tornado, hail.
  const a3 = part(sec, 1.5, 1.4);
  panel(x, 48, 806, W - 96, 300, tc, Math.min(1, a3 * 2));
  x.globalAlpha = Math.min(1, a3 * 2);
  x.fillStyle = "#8fa0bf";
  x.font = f(700, 22);
  x.textAlign = "left";
  x.fillText("TODAY'S CHANCES", 80, 850);
  x.textAlign = "right";
  x.fillStyle = d.spc.cat && d.spc.cat !== "TSTM" ? p.torn : "#8fa0bf";
  x.font = f(800, 22);
  x.fillText(
    d.spc.cat
      ? `SPC · ${CAT_WORD[d.spc.cat] ?? d.spc.cat}`
      : "SPC · No severe risk",
    W - 80,
    850,
  );
  const cols = [180, 420, 660, 900];
  ring(
    x,
    cols[0],
    948,
    d.today.rain,
    "Rain",
    d.today.rain >= 60
      ? "Bring an umbrella"
      : d.today.rain >= 30
        ? "Maybe a shower"
        : "Staying dry",
    p.rain,
    a3,
    sec,
  );
  ring(
    x,
    cols[1],
    948,
    d.today.storm,
    "Storms",
    d.today.storm >= 40
      ? "Storms likely"
      : d.today.storm > 0
        ? "A few possible"
        : "None expected",
    p.storm,
    a3,
    sec,
  );
  ring(
    x,
    cols[2],
    948,
    d.spc.torn,
    "Tornado",
    d.spc.sigTorn
      ? "Strong ones possible"
      : d.spc.torn
        ? "Within 25 mi"
        : "None expected",
    p.torn,
    a3,
    sec,
  );
  ring(
    x,
    cols[3],
    948,
    d.spc.hail,
    "Hail",
    d.spc.sigHail
      ? "2 in.+ possible"
      : d.spc.hail
        ? "Within 25 mi"
        : "None expected",
    p.hail,
    a3,
    sec,
  );
  x.globalAlpha = 1;

  // The week: each day rises in, its temperature range as a glowing bar.
  const days: HerDay[] = d.week.slice(0, 7);
  if (days.length) {
    const a4 = part(sec, 2.2, 0.6);
    panel(x, 48, 1126, W - 96, 200, tc, a4);
    const lo = Math.min(...days.map((y) => y.lo ?? y.hi ?? 0)),
      hi2 = Math.max(...days.map((y) => y.hi ?? y.lo ?? 0));
    const cw = (W - 120) / days.length;
    days.forEach((y, i) => {
      const t = part(sec, 2.3 + i * 0.12, 0.6),
        cx = 60 + cw * (i + 0.5);
      x.save();
      x.globalAlpha = t;
      x.translate(0, 26 * (1 - t));
      x.textAlign = "center";
      x.fillStyle = i === 0 ? tc : "#dbe4f5";
      x.font = f(800, 22);
      x.fillText(i === 0 ? "TODAY" : y.name.toUpperCase(), cx, 1166);
      icon(x, y.sky, cx, 1206, 54, skyColor(y.sky, p), sec, p);
      // Range bar.
      const bx = cx - 30,
        bw = 60,
        k0 = (v: number) => (v - lo) / (hi2 - lo || 1);
      const l = y.lo ?? y.hi ?? 0,
        h = y.hi ?? y.lo ?? 0;
      x.fillStyle = "rgba(255,255,255,0.08)";
      rr(x, bx, 1244, bw, 6, 3);
      x.fill();
      const g = x.createLinearGradient(bx, 0, bx + bw, 0);
      g.addColorStop(0, tempColor(l, p));
      g.addColorStop(1, tempColor(h, p));
      x.fillStyle = g;
      x.shadowColor = tempColor(h, p);
      x.shadowBlur = 8;
      rr(x, bx + bw * k0(l), 1244, Math.max(6, bw * (k0(h) - k0(l))), 6, 3);
      x.fill();
      x.shadowBlur = 0;
      x.fillStyle = "#ffffff";
      x.font = f(800, 22);
      x.fillText(`${y.hi ?? "–"}°`, cx - 18, 1282);
      x.fillStyle = "#8fa0bf";
      x.font = f(600, 20);
      x.fillText(`${y.lo ?? "–"}°`, cx + 20, 1282);
      x.fillStyle = y.storm > 0 ? p.storm : p.rain;
      x.font = f(800, 18);
      x.fillText(y.storm > 0 ? `⚡${y.storm}%` : `${y.rain}%`, cx, 1308);
      x.restore();
    });
  }
  x.restore();
}

/** Seconds the intro takes, for the preview. */
export const introSecs = INTRO;
