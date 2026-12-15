"use client";

import { useEffect } from "react";
import { HIGH_STEPS, highColor } from "@/lib/map/highs";
import { tvc } from "@/lib/tv/colors";
import { useColors, useFeed, useScene } from "../core";
import { Empty, useDone } from "./PlaceKit";
import { Hud, alpha, ease, haloText, type HudCtx } from "./video/clip";

/**
 * Tale of Two Cities (Jay's Social Corner, list W3): the hottest and the coldest big city in the
 * lower 48 right now, side by side in full color fields (the colors are the site's temperature
 * scale, editable in Map & data colors), with the gap in degrees in the middle. The owner can
 * type two cities of their own. Drawn on one canvas, so it plays the same on a phone and on the
 * render server.
 */
export const TWO_CITIES_CLIP = 11;

type City = { name: string; st: string; f: number; pop: number };
type Pair = { hot: City; cold: City; gap: number; auto: boolean; at: string };

/** One kind line for any temperature. Never about the people who live there. */
export function lineFor(f: number): string {
  if (f >= 100) return "Stay hydrated and out of the afternoon sun.";
  if (f >= 85) return "Shorts, sunscreen and a cold drink weather.";
  if (f >= 70) return "A comfortable day to be outside.";
  if (f >= 55) return "A light jacket and you are set.";
  if (f >= 40) return "A coat day, but not a bad one.";
  if (f >= 25) return "Hats and gloves weather.";
  if (f >= 5) return "Bundle up. Skin freezes fast out there.";
  return "Dangerous cold. Keep outdoor time short.";
}

const clamp = (v: number) => Math.min(1, Math.max(0, v));
const seg = (sec: number, a: number, b: number) => clamp((sec - a) / (b - a));
/** A pseudo random number from an index, the same on every frame. */
const rnd = (i: number) => {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

function wrap(g: CanvasRenderingContext2D, text: string, max: number) {
  const out: string[] = [];
  let line = "";
  for (const w of text.split(" ")) {
    const t = line ? `${line} ${w}` : w;
    if (g.measureText(t).width > max && line) {
      out.push(line);
      line = w;
    } else line = t;
  }
  if (line) out.push(line);
  return out;
}

export default function TwoCities() {
  const ctx = useScene();
  const colors = useColors();
  const a = String(ctx.opt.cityA ?? "").trim();
  const b = String(ctx.opt.cityB ?? "").trim();
  const q =
    a && b ? `?a=${encodeURIComponent(a)}&b=${encodeURIComponent(b)}` : "";
  const { data, failed } = useFeed<Pair>(`/api/tv/cities${q}`, 600_000);
  useDone(!!data || failed);
  useEffect(() => {
    if (!data) return;
    ctx.title({
      kick: "Tale of two cities",
      title: "Tale of|Two Cities",
      sub: `${data.gap}° apart right now`,
    });
    // ctx.title is stable for this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);
  if (!data)
    return failed ? (
      <Empty
        title="No pair of cities right now"
        text="The weather stations did not answer just now, or one of the cities has no recent reading."
      />
    ) : null;

  const ramp = HIGH_STEPS.map((_, i) => tvc(colors, `tv:highs:${i}`));
  const edge = tvc(colors, "tv:vid:edge");
  const panel = tvc(colors, "tv:vid:panel");
  const ground = tvc(colors, "tv:vid:dim");

  const draw = (h: HudCtx) => {
    const { g, w: W, h: H, u, sec } = h;
    const tall = h.portrait;
    const top = H * (tall ? 0.2 : 0.25);
    g.fillStyle = alpha(ground, 1);
    g.fillRect(0, 0, W, H);
    const sides = [
      { c: data.hot, hot: true },
      { c: data.cold, hot: false },
    ];
    const slide = ease(seg(sec, 0, 0.9));
    const slant = (tall ? 0.05 : 0.06) * Math.min(W, H);
    sides.forEach(({ c: city, hot }, i) => {
      const col = highColor(city.f, ramp);
      // The panel's polygon: halves cut on a slant, sliding in from their own edges.
      const x0 = tall ? 0 : i === 0 ? 0 : W / 2;
      const x1 = tall ? W : i === 0 ? W / 2 : W;
      const y0 = tall ? (i === 0 ? top : top + (H - top) / 2) : top;
      const y1 = tall ? (i === 0 ? top + (H - top) / 2 : H) : H;
      const off = (1 - slide) * (tall ? W : W / 2) * (i === 0 ? -1 : 1);
      g.save();
      g.translate(off, 0);
      g.beginPath();
      if (tall) {
        g.moveTo(x0, i === 0 ? y0 : y0 + slant);
        g.lineTo(x1, i === 0 ? y0 : y0 - slant);
        g.lineTo(x1, i === 0 ? y1 - slant : y1);
        g.lineTo(x0, i === 0 ? y1 + slant : y1);
      } else {
        g.moveTo(i === 0 ? x0 : x0 + slant, y0);
        g.lineTo(i === 0 ? x1 + slant : x1, y0);
        g.lineTo(i === 0 ? x1 - slant : x1, y1);
        g.lineTo(i === 0 ? x0 : x0 - slant, y1);
      }
      g.closePath();
      g.clip();
      const grad = tall
        ? g.createLinearGradient(0, y0, 0, y1)
        : g.createLinearGradient(x0, 0, x1, 0);
      grad.addColorStop(0, alpha(col, 0.96));
      grad.addColorStop(1, alpha(col, 0.62));
      g.fillStyle = grad;
      g.fillRect(
        x0 - slant,
        y0 - slant,
        x1 - x0 + 2 * slant,
        y1 - y0 + 2 * slant,
      );
      // Shade the far edge so the white type always reads, whatever the color.
      const sh = g.createLinearGradient(0, y0, 0, y1);
      sh.addColorStop(0, "rgba(2,4,12,0.05)");
      sh.addColorStop(1, "rgba(2,4,12,0.55)");
      g.fillStyle = sh;
      g.fillRect(
        x0 - slant,
        y0 - slant,
        x1 - x0 + 2 * slant,
        y1 - y0 + 2 * slant,
      );
      // Weather in the field: slow sun rays on the warm side, falling flakes on the cold side.
      g.globalCompositeOperation = "lighter";
      if (hot) {
        const cx = tall ? x0 + (x1 - x0) * 0.82 : x0 + (x1 - x0) * 0.2;
        const cy = tall ? y0 + (y1 - y0) * 0.1 : y0 + (y1 - y0) * 0.12;
        for (let r = 0; r < 14; r++) {
          const ang = (r / 14) * Math.PI * 2 + sec * 0.06;
          g.fillStyle = alpha("#ffffff", 0.045);
          g.beginPath();
          g.moveTo(cx, cy);
          g.arc(cx, cy, Math.max(W, H), ang, ang + 0.1);
          g.closePath();
          g.fill();
        }
        const glow = g.createRadialGradient(cx, cy, 0, cx, cy, 260 * u);
        glow.addColorStop(0, alpha("#fff4c8", 0.5));
        glow.addColorStop(1, alpha("#fff4c8", 0));
        g.fillStyle = glow;
        g.fillRect(cx - 260 * u, cy - 260 * u, 520 * u, 520 * u);
      } else {
        for (let n = 0; n < 70; n++) {
          const sp = 40 + rnd(n) * 80;
          const fx = x0 + rnd(n + 100) * (x1 - x0);
          const fy =
            y0 + ((rnd(n + 200) * (y1 - y0) + sec * sp * u) % (y1 - y0));
          const sway = Math.sin(sec * 0.9 + n) * 14 * u;
          g.fillStyle = alpha("#ffffff", 0.18 + rnd(n + 300) * 0.3);
          g.beginPath();
          g.arc(fx + sway, fy, (2 + rnd(n + 400) * 4) * u, 0, Math.PI * 2);
          g.fill();
        }
      }
      g.globalCompositeOperation = "source-over";

      // The type, kept clear of the middle where the gap sits.
      const cx = (x0 + x1) / 2 + (tall ? 0 : (i === 0 ? -1 : 1) * W * 0.02);
      const span = (x1 - x0) * 0.86;
      const room = tall ? y1 - y0 : H - top;
      const nameY = tall
        ? i === 0
          ? y0 + room * 0.2
          : y0 + room * 0.3
        : top + room * 0.27;
      const nameIn = ease(seg(sec, 0.5 + i * 0.12, 1.3 + i * 0.12));
      g.save();
      g.globalAlpha = nameIn;
      g.translate(0, (1 - nameIn) * 24 * u);
      g.textBaseline = "alphabetic";
      let size = 96;
      g.font = `800 ${size * u}px ${h.font.display}`;
      while (g.measureText(city.name.toUpperCase()).width > span && size > 40) {
        size -= 4;
        g.font = `800 ${size * u}px ${h.font.display}`;
      }
      haloText(h, city.name.toUpperCase(), cx, nameY, {
        size,
        color: "#ffffff",
        align: "center",
      });
      g.font = `700 ${26 * u}px ${h.font.mono}`;
      g.letterSpacing = `${4 * u}px`;
      g.textAlign = "center";
      g.fillStyle = alpha("#ffffff", 0.92);
      g.fillText(
        `${city.st} · ${hot ? "WARMEST" : "COLDEST"}${data.auto ? " BIG CITY" : ""}`,
        cx,
        nameY + 44 * u,
      );
      g.letterSpacing = "0px";
      g.restore();

      // The temperature counts up to its reading.
      const k = ease(seg(sec, 0.9 + i * 0.1, 2.7 + i * 0.1));
      const shown = Math.round(city.f * k);
      const tempY = nameY + room * (tall ? 0.3 : 0.42);
      g.save();
      g.textAlign = "center";
      g.font = `800 ${(tall ? 250 : 230) * u}px ${h.font.display}`;
      g.lineJoin = "round";
      g.lineWidth = 14 * u;
      g.strokeStyle = "rgba(2,4,10,0.5)";
      g.strokeText(`${shown}°`, cx, tempY);
      g.fillStyle = "#ffffff";
      g.fillText(`${shown}°`, cx, tempY);
      g.restore();
      const fin = ease(seg(sec, 3.2 + i * 0.15, 4.1 + i * 0.15));
      g.save();
      g.globalAlpha = fin;
      g.font = `600 ${30 * u}px ${h.font.body}`;
      g.textAlign = "center";
      g.fillStyle = "#ffffff";
      const lines = wrap(g, lineFor(city.f), span);
      lines.forEach((l, n) =>
        g.fillText(l, cx, tempY + 64 * u + n * 40 * u + (1 - fin) * 10 * u),
      );
      g.restore();
      g.restore();
    });

    // The gap, in the middle, popping in last.
    const pop = seg(sec, 2.7, 3.5);
    if (pop > 0) {
      const mx = W / 2;
      const my = tall ? top + (H - top) / 2 : top + (H - top) / 2;
      const s = pop < 1 ? 1 + Math.sin(pop * Math.PI) * 0.18 : 1;
      const r = (tall ? 128 : 138) * u * ease(pop) * s;
      const pulse = 0.5 + 0.5 * Math.sin(sec * 3);
      g.save();
      g.beginPath();
      g.arc(mx, my, r + (10 + 8 * pulse) * u, 0, Math.PI * 2);
      g.fillStyle = alpha(edge, 0.18);
      g.fill();
      g.beginPath();
      g.arc(mx, my, r, 0, Math.PI * 2);
      g.fillStyle = alpha(panel, 0.97);
      g.fill();
      g.lineWidth = 5 * u;
      g.strokeStyle = edge;
      g.stroke();
      g.globalAlpha = ease(pop);
      g.textAlign = "center";
      g.textBaseline = "alphabetic";
      g.fillStyle = "#ffffff";
      g.font = `800 ${(data.gap >= 100 ? 92 : 108) * u}px ${h.font.display}`;
      g.fillText(
        `${Math.round(data.gap * ease(seg(sec, 2.7, 3.6)))}°`,
        mx,
        my + 26 * u,
      );
      g.font = `700 ${19 * u}px ${h.font.mono}`;
      g.letterSpacing = `${3 * u}px`;
      g.fillStyle = edge;
      g.fillText("DEGREES APART", mx, my + 62 * u);
      g.letterSpacing = "0px";
      g.restore();
    }
  };
  return <Hud draw={draw} />;
}
