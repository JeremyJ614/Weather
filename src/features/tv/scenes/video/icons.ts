import { alpha } from "./clip";

/**
 * Weather symbols drawn straight on the clip's canvas (the Social Corner videos), so they can
 * move: rays turn, drops fall, flakes drift, a bolt flashes. `t` is seconds; `s` the size of the
 * square the symbol lives in, centered on (x, y).
 */
export type Sky =
  | "clear"
  | "partly"
  | "cloudy"
  | "rain"
  | "storm"
  | "snow"
  | "fog"
  | "wind"
  | "night"
  | "mix";

/** The symbol for a forecast phrase ("Mostly Sunny", "Showers And Thunderstorms Likely"). */
export function skyOf(short: string, isDay = true): Sky {
  const t = short.toLowerCase();
  if (/thunder|t-storm/.test(t)) return "storm";
  if (/freezing|sleet|wintry|ice/.test(t)) return "mix";
  if (/snow|flurr|blizzard/.test(t)) return "snow";
  if (/rain|shower|drizzle/.test(t)) return "rain";
  if (/fog|haze|smoke|mist/.test(t)) return "fog";
  if (/windy|breezy|blustery/.test(t)) return "wind";
  if (/partly|mostly sunny|mostly clear|scattered/.test(t))
    return isDay ? "partly" : "night";
  if (/cloud|overcast/.test(t)) return "cloudy";
  return isDay ? "clear" : "night";
}

function cloud(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  s: number,
  fill: string,
  edge?: string,
) {
  // Three round puffs and a flat base, all drawn the same way round so they fill as one shape.
  g.beginPath();
  g.arc(x - 0.17 * s, y + 0.03 * s, 0.15 * s, 0, Math.PI * 2);
  g.moveTo(x + 0.2 * s, y - 0.07 * s);
  g.arc(x, y - 0.07 * s, 0.2 * s, 0, Math.PI * 2);
  g.moveTo(x + 0.33 * s, y + 0.04 * s);
  g.arc(x + 0.19 * s, y + 0.04 * s, 0.14 * s, 0, Math.PI * 2);
  g.rect(x - 0.17 * s, y + 0.03 * s, 0.36 * s, 0.15 * s);
  g.fillStyle = fill;
  g.fill("nonzero");
  if (edge) {
    g.lineWidth = 0.02 * s;
    g.strokeStyle = edge;
    g.stroke();
  }
}

function sun(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  s: number,
  t: number,
  color: string,
) {
  g.save();
  g.shadowColor = color;
  g.shadowBlur = 0.2 * s;
  g.beginPath();
  g.arc(x, y, 0.19 * s, 0, Math.PI * 2);
  g.fillStyle = color;
  g.fill();
  g.shadowBlur = 0;
  g.lineCap = "round";
  g.lineWidth = 0.045 * s;
  g.strokeStyle = color;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + t * 0.35;
    const pulse = 1 + 0.08 * Math.sin(t * 2 + i);
    g.beginPath();
    g.moveTo(x + Math.cos(a) * 0.27 * s, y + Math.sin(a) * 0.27 * s);
    g.lineTo(
      x + Math.cos(a) * 0.38 * s * pulse,
      y + Math.sin(a) * 0.38 * s * pulse,
    );
    g.stroke();
  }
  g.restore();
}

/** Draws a symbol; `ink` is the clip's text color, `accent` the sun and glow. */
export function drawSky(
  g: CanvasRenderingContext2D,
  kind: Sky,
  x: number,
  y: number,
  s: number,
  t: number,
  o: {
    ink: string;
    accent: string;
    rain?: string;
    snow?: string;
    bolt?: string;
  },
) {
  const gray = alpha(o.ink, 0.88);
  const dark = alpha(o.ink, 0.52);
  const rainC = o.rain ?? "#5cc8ff";
  const snowC = o.snow ?? "#e8f4ff";
  const boltC = o.bolt ?? "#ffe14d";
  g.save();
  g.lineCap = "round";
  g.lineJoin = "round";
  if (kind === "clear") sun(g, x, y, s, t, o.accent);
  else if (kind === "night") {
    g.shadowColor = "#cdd6ff";
    g.shadowBlur = 0.2 * s;
    g.beginPath();
    g.arc(x, y, 0.26 * s, 0, Math.PI * 2);
    g.fillStyle = "#e9eeff";
    g.fill();
    g.globalCompositeOperation = "destination-out";
    g.shadowBlur = 0;
    g.beginPath();
    g.arc(x + 0.12 * s, y - 0.07 * s, 0.24 * s, 0, Math.PI * 2);
    g.fill();
  } else if (kind === "partly") {
    sun(g, x - 0.12 * s, y - 0.12 * s, s * 0.9, t, o.accent);
    cloud(g, x + 0.06 * s, y + 0.1 * s, s, gray);
  } else if (kind === "cloudy") {
    cloud(g, x + 0.1 * s, y - 0.08 * s, s * 0.8, dark);
    cloud(g, x - 0.04 * s, y + 0.06 * s, s, gray);
  } else if (kind === "fog") {
    cloud(g, x, y - 0.1 * s, s * 0.85, gray);
    g.lineWidth = 0.05 * s;
    g.strokeStyle = alpha(o.ink, 0.6);
    for (let i = 0; i < 3; i++) {
      const dx = Math.sin(t * 0.9 + i * 1.7) * 0.05 * s;
      g.beginPath();
      g.moveTo(x - 0.3 * s + dx, y + (0.14 + i * 0.1) * s);
      g.lineTo(x + 0.3 * s + dx, y + (0.14 + i * 0.1) * s);
      g.stroke();
    }
  } else if (kind === "wind") {
    g.lineWidth = 0.055 * s;
    g.strokeStyle = gray;
    for (let i = 0; i < 3; i++) {
      const yy = y + (i - 1) * 0.17 * s;
      const sh = Math.sin(t * 2 + i) * 0.04 * s;
      g.beginPath();
      g.moveTo(x - 0.32 * s, yy);
      g.lineTo(x + (0.18 + sh / s) * s, yy);
      g.arc(
        x + 0.18 * s,
        yy - 0.07 * s,
        0.07 * s,
        Math.PI / 2,
        -Math.PI * 0.9,
        true,
      );
      g.stroke();
    }
  } else {
    // rain, storm, snow, mix: a cloud with something falling from it.
    cloud(g, x, y - 0.12 * s, s * 0.95, kind === "storm" ? dark : gray);
    if (kind === "storm") {
      const flash = Math.max(0, Math.sin(t * 5.2)) ** 6;
      g.save();
      g.shadowColor = boltC;
      g.shadowBlur = (0.1 + 0.3 * flash) * s;
      g.fillStyle = boltC;
      g.beginPath();
      g.moveTo(x + 0.02 * s, y + 0.0 * s);
      g.lineTo(x - 0.1 * s, y + 0.2 * s);
      g.lineTo(x - 0.01 * s, y + 0.2 * s);
      g.lineTo(x - 0.07 * s, y + 0.38 * s);
      g.lineTo(x + 0.12 * s, y + 0.14 * s);
      g.lineTo(x + 0.02 * s, y + 0.14 * s);
      g.closePath();
      g.fill();
      g.restore();
    }
    const n = kind === "snow" ? 4 : 5;
    for (let i = 0; i < n; i++) {
      const ph = (t * (kind === "snow" ? 0.5 : 1.3) + i / n) % 1;
      const px =
        x +
        (i / (n - 1) - 0.5) * 0.5 * s +
        (kind === "snow" ? Math.sin(t * 2 + i) * 0.03 * s : 0);
      const py = y + 0.1 * s + ph * 0.34 * s;
      g.globalAlpha = Math.min(1, ph * 6) * Math.min(1, (1 - ph) * 4);
      if (kind === "snow" || (kind === "mix" && i % 2)) {
        g.beginPath();
        g.arc(px, py, 0.034 * s, 0, Math.PI * 2);
        g.fillStyle = snowC;
        g.fill();
      } else {
        g.lineWidth = 0.04 * s;
        g.strokeStyle = rainC;
        g.beginPath();
        g.moveTo(px, py);
        g.lineTo(px - 0.04 * s, py + 0.09 * s);
        g.stroke();
      }
    }
  }
  g.restore();
}
