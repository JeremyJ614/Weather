"use client";

import { useEffect, useRef } from "react";
import { ltBand } from "@/lib/lightning/style";
import { offset } from "@/lib/lightning/around";
import { MODEL_CITIES } from "@/lib/models/cities";
import s from "./Lightning.module.css";

type Pt = [number, number, number];
type Lines = {
  features: {
    properties: { kind: string };
    geometry: {
      type: string;
      coordinates: [number, number][][] | [number, number][];
    };
  }[];
};
let lines: Promise<Lines> | null = null;

/**
 * The radar scope: you in the middle, state lines underneath, lightning in NOAA's bands. The
 * picture is drawn once per update; the sweep and pulses are plain transforms on top of it.
 */
export function Scope({
  at,
  range,
  rings,
  now,
  past,
  spots,
  c,
  label,
}: {
  at: [number, number];
  range: number;
  rings: number[];
  /** Lightning in the newest frame, miles east and north. */
  now: Pt[];
  /** Lightning over the last few hours, drawn faint under it. */
  past: Pt[];
  spots: { x: number; y: number; name: string }[];
  c: (k: string) => string;
  label: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const colors = ["light", "moderate", "heavy", "intense", "extreme"]
    .map(c)
    .join();
  const [lat, lon] = at;
  useEffect(() => {
    const cv = ref.current;
    const g = cv?.getContext("2d");
    if (!cv || !g) return;
    let live = true;
    const css = getComputedStyle(cv);
    const muted = css.getPropertyValue("--muted").trim() || "#8b8fa8";
    const accent = css.getPropertyValue("--accent").trim() || "#d9b45b";
    const draw = (geo: Lines | null) => {
      if (!live) return;
      const S = 720;
      cv.width = S;
      cv.height = S;
      const C = S / 2;
      const R = C - 6;
      const k = R / range;
      const bg = g.createRadialGradient(C, C, 0, C, C, R);
      bg.addColorStop(0, "#141a30");
      bg.addColorStop(1, "#080a14");
      g.fillStyle = bg;
      g.beginPath();
      g.arc(C, C, R, 0, 7);
      g.fill();
      g.save();
      g.clip();
      if (geo) {
        g.lineJoin = "round";
        for (const f of geo.features) {
          const state = f.properties.kind === "state";
          if (!state && range > 200 && f.properties.kind === "county") continue;
          g.strokeStyle = state ? "#8fa0d8" : "#5c6a9c";
          g.globalAlpha = state ? 0.55 : 0.3;
          g.lineWidth = state ? 2 : 1;
          const parts = (
            f.geometry.type === "LineString"
              ? [f.geometry.coordinates]
              : f.geometry.coordinates
          ) as [number, number][][];
          g.beginPath();
          for (const part of parts) {
            part.forEach(([x, y], i) => {
              const [dx, dy] = offset([lat, lon], y, x);
              if (i) g.lineTo(C + dx * k, C - dy * k);
              else g.moveTo(C + dx * k, C - dy * k);
            });
          }
          g.stroke();
        }
      }
      const dot = (list: Pt[], size: number, a: number, glow: number) => {
        for (const [dx, dy, cls] of list) {
          const [x, y] = [C + dx * k, C - dy * k];
          const col = c(ltBand(cls).key);
          if (glow) {
            const h = g.createRadialGradient(x, y, 0, x, y, size * glow);
            h.addColorStop(0, col);
            h.addColorStop(1, "transparent");
            g.fillStyle = h;
            g.globalAlpha = 0.07;
            g.fillRect(
              x - size * glow,
              y - size * glow,
              size * glow * 2,
              size * glow * 2,
            );
          }
          g.fillStyle = col;
          g.globalAlpha = a;
          g.beginPath();
          g.arc(x, y, size, 0, 7);
          g.fill();
        }
      };
      // Town names under the lightning, the biggest first, skipping any that would collide.
      const put: [number, number][] = [];
      g.textAlign = "center";
      g.font = "600 20px sans-serif";
      for (const [name, y0, x0] of [...MODEL_CITIES].sort(
        (a, b) => a[3] - b[3],
      )) {
        const [dx, dy] = offset([lat, lon], y0, x0);
        const [x, y] = [C + dx * k, C - dy * k];
        if (Math.hypot(x - C, y - C) > R - 60 || Math.hypot(x - C, y - C) < 40)
          continue;
        if (put.some(([a, b]) => Math.abs(a - x) < 120 && Math.abs(b - y) < 44))
          continue;
        if (put.length >= 12) break;
        put.push([x, y]);
        g.fillStyle = "#aab4d8";
        g.globalAlpha = 0.8;
        g.beginPath();
        g.arc(x, y, 3, 0, 7);
        g.fill();
        g.fillText(name, x, y - 9);
      }
      // Cells are 0.2° (about 14 miles) in the wide view and 2.5 miles close up.
      dot(past, Math.max(3, 6 * k), 0.26, 0);
      dot(now, Math.max(3.4, 1.7 * k), 0.9, 4);
      g.restore();
      g.globalAlpha = 1;
      g.font = "600 21px monospace";
      g.textAlign = "center";
      for (const r of rings) {
        g.strokeStyle = r === 10 ? c("heavy") : muted;
        g.globalAlpha = r === 10 ? 0.75 : 0.3;
        g.lineWidth = 1.6;
        g.beginPath();
        g.arc(C, C, Math.min(R, r * k), 0, 7);
        g.stroke();
        if (r * k > 34) {
          g.globalAlpha = 1;
          g.lineWidth = 6;
          g.strokeStyle = "#0a0c18";
          g.strokeText(`${r} mi`, C, C + r * k - 9);
          g.fillStyle = muted;
          g.fillText(`${r} mi`, C, C + r * k - 9);
        }
      }
      g.globalAlpha = 0.85;
      g.fillStyle = accent;
      g.font = "800 21px sans-serif";
      for (const [t, x, y] of [
        ["N", C, 32],
        ["S", C, S - 40 + (rings.at(-1)! * k > R - 4 ? -14 : 18)],
        ["E", S - 26, C + 7],
        ["W", 26, C + 7],
      ] as const)
        if (t !== "S") g.fillText(t, x, y);
      g.globalAlpha = 1;
    };
    draw(null);
    (lines ??= fetch("/geo/us-lines.json").then((r) => r.json()))
      .then(draw)
      .catch(() => {
        lines = null;
      });
    return () => {
      live = false;
    };
  }, [lat, lon, range, rings, now, past, colors]); // eslint-disable-line react-hooks/exhaustive-deps -- `colors` stands for c
  const pos = (x: number, y: number) => ({
    left: `${50 + (x / range) * 49.2}%`,
    top: `${50 - (y / range) * 49.2}%`,
  });
  return (
    <div className={s.scope}>
      <canvas ref={ref} role="img" aria-label={label} />
      <i className={s.sweep} aria-hidden />
      {spots.map((p) => (
        <span
          key={`${p.x}${p.y}`}
          className={s.ping}
          style={pos(p.x, p.y)}
          data-side={p.x > range * 0.35 ? "left" : undefined}
        >
          <i />
          <b>{p.name}</b>
        </span>
      ))}
      <i className={s.you} aria-hidden />
    </div>
  );
}
