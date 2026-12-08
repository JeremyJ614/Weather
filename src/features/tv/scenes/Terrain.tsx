"use client";

import { useEffect, useRef } from "react";
import { useScene } from "../core";
import s from "./Terrain.module.css";

/**
 * A 3D bar terrain for Jay's Social Corner screens (Storm Timing Index, River & Flood Gauges):
 * rows of columns on a dark plate that sways slowly left and right so the depth reads. Drawn on
 * one 2D canvas marked `data-live`, so a GIF or video of the screen lays the current angle on
 * every frame (features/tv/capture.ts) and a picture shows it where it happens to be. Reduce
 * Motion holds it still.
 */
export type LiveRow = { label: string; color: string };
export type LivePlane = { at: number; color: string; label: string };
export type LiveTerrainProps = {
  rows: LiveRow[];
  /** values[row][col], 0 to `max`; null is no data. */
  values: (number | null)[][];
  max: number;
  /** Labels under the front edge (every `every` columns). */
  ticks: (string | undefined)[];
  /** Columns drawn darker (night). */
  dim?: boolean[];
  /** Level lines across the plate (flood stages). */
  planes?: LivePlane[];
  /** Aspect ratio of the canvas, width over height. */
  aspect?: number;
  /** One color per cell, by value; the row's color otherwise. */
  cell?: (row: number, col: number, v: number) => string;
};

type V3 = [number, number, number];
const DEG = Math.PI / 180;

const parse = (c: string): [number, number, number] => {
  const m = /^#?([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(c.trim());
  if (m) return [+`0x${m[1]}`, +`0x${m[2]}`, +`0x${m[3]}`];
  const r = /rgba?\(\s*(\d+)[ ,]+(\d+)[ ,]+(\d+)/.exec(c);
  return r ? [+r[1], +r[2], +r[3]] : [200, 200, 200];
};
const shade = (c: [number, number, number], k: number, a = 1) =>
  `rgba(${Math.round(Math.min(255, c[0] * k))},${Math.round(Math.min(255, c[1] * k))},${Math.round(Math.min(255, c[2] * k))},${a})`;

export function LiveTerrain(p: LiveTerrainProps) {
  const ctx = useScene();
  const cv = useRef<HTMLCanvasElement>(null);
  const props = useRef(p);
  useEffect(() => {
    props.current = p;
  });
  const calm = ctx.calm || !!ctx.editing;

  useEffect(() => {
    const c = cv.current;
    if (!c) return;
    let raf = 0;
    let visible = true;
    const t0 = performance.now();

    const draw = (now: number) => {
      const P = props.current;
      const W = c.clientWidth;
      const H = c.clientHeight;
      if (!W || !H) return;
      const dpr = window.devicePixelRatio || 1;
      const pw = Math.round(W * dpr);
      const ph = Math.round(H * dpr);
      if (c.width !== pw || c.height !== ph) {
        c.width = pw;
        c.height = ph;
      }
      const g = c.getContext("2d");
      if (!g) return;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, W, H);
      const cs = getComputedStyle(c);
      const mono = cs.getPropertyValue("--ff-jetbrains").trim() || "monospace";
      const nR = P.rows.length;
      const nC = P.values[0]?.length ?? 0;
      if (!nR || !nC) return;
      // The camera sways ±17° around a front-on view, tilted down 48°.
      const yaw = calm
        ? -14 * DEG
        : Math.sin(((now - t0) / 1000) * 0.62) * 17 * DEG;
      const pitch = 48 * DEG;
      const cy = Math.cos(yaw);
      const sy = Math.sin(yaw);
      const cp = Math.cos(pitch);
      const sp = Math.sin(pitch);
      // The plate: columns along x, rows along z; a column is dx wide and dz deep.
      const dx = 2 / nC;
      const rowGap = nR > 4 ? 0.22 : 0.34;
      // The plate gets deeper with more rows, but stays a wide, low stage.
      const depth = Math.min(1.6, Math.max(0.95, 0.32 * nR));
      const stepZ = depth / nR;
      const dz = stepZ * (1 - rowGap);
      const hMax = 0.7;
      const X = (i: number) => -1 + (i + 0.5) * dx;
      const Z = (r: number) => -depth / 2 + (r + 0.5) * stepZ;
      const proj = (x: number, y: number, z: number): V3 => {
        const xr = x * cy + z * sy;
        const zr = -x * sy + z * cy;
        return [xr, y * cp - zr * sp, zr];
      };
      // Fit the plate in the canvas: the projected corners and column tops at the sway's widest,
      // inside what is left of the canvas after the row names (left) and hour ticks (bottom).
      const px0 = -1.04;
      const px1 = 1.04;
      const pz0 = -depth / 2 - 0.05;
      const pz1 = depth / 2 + 0.05;
      const fs = Math.max(11, W * 0.021);
      g.font = `700 ${fs}px ${mono}`;
      const labW =
        Math.max(
          0,
          ...P.rows.map((r) => g.measureText(r.label.toUpperCase()).width),
        ) + 14;
      const ext = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
      for (const yw of [-17 * DEG, 0, 17 * DEG])
        for (const x of [px0, px1])
          for (const z of [pz0, pz1])
            for (const y of [0, hMax * 1.05]) {
              const xr = x * Math.cos(yw) + z * Math.sin(yw);
              const zr = -x * Math.sin(yw) + z * Math.cos(yw);
              const yr = y * cp - zr * sp;
              ext.x0 = Math.min(ext.x0, xr);
              ext.x1 = Math.max(ext.x1, xr);
              ext.y0 = Math.min(ext.y0, yr);
              ext.y1 = Math.max(ext.y1, yr);
            }
      const left = labW;
      const right = W - 8;
      const top = 8;
      const bottom = H - fs * 2.3;
      const fitK = Math.min(
        (right - left) / (ext.x1 - ext.x0),
        (bottom - top) / (ext.y1 - ext.y0),
      );
      const ox = left + (right - left) / 2 - ((ext.x0 + ext.x1) / 2) * fitK;
      const oy = top + (bottom - top) / 2 + ((ext.y0 + ext.y1) / 2) * fitK;
      const S = (pt: V3): [number, number] => [
        ox + pt[0] * fitK,
        oy - pt[1] * fitK,
      ];
      const poly = (pts: V3[], fill: string, stroke?: string) => {
        g.beginPath();
        pts.forEach((q, i) => {
          const [a, b] = S(q);
          if (i) g.lineTo(a, b);
          else g.moveTo(a, b);
        });
        g.closePath();
        g.fillStyle = fill;
        g.fill();
        if (stroke) {
          g.strokeStyle = stroke;
          g.lineWidth = 1;
          g.stroke();
        }
      };
      // The plate.
      poly(
        [
          proj(px0, 0, pz0),
          proj(px1, 0, pz0),
          proj(px1, 0, pz1),
          proj(px0, 0, pz1),
        ],
        "rgba(14,20,38,0.92)",
        "rgba(255,255,255,0.14)",
      );
      // Night columns darken the plate beneath them.
      P.dim?.forEach((d, i) => {
        if (!d) return;
        poly(
          [
            proj(-1 + i * dx, 0, pz0),
            proj(-1 + (i + 1) * dx, 0, pz0),
            proj(-1 + (i + 1) * dx, 0, pz1),
            proj(-1 + i * dx, 0, pz1),
          ],
          "rgba(0,0,0,0.32)",
        );
      });
      // Grid lines along the rows.
      g.strokeStyle = "rgba(255,255,255,0.07)";
      g.lineWidth = 1;
      for (let r = 0; r <= nR; r++) {
        const z = -depth / 2 + r * stepZ;
        const [a, b] = [S(proj(px0, 0, z)), S(proj(px1, 0, z))];
        g.beginPath();
        g.moveTo(a[0], a[1]);
        g.lineTo(b[0], b[1]);
        g.stroke();
      }
      // The columns, far to near.
      type Box = { r: number; i: number; zr: number };
      const boxes: Box[] = [];
      for (let r = 0; r < nR; r++)
        for (let i = 0; i < nC; i++)
          if (P.values[r][i] != null)
            boxes.push({ r, i, zr: proj(X(i), 0, Z(r))[2] });
      boxes.sort((a, b) => a.zr - b.zr); // far to near: a larger depth is nearer the camera
      const planesAt = [...(P.planes ?? [])];
      for (const { r, i } of boxes) {
        const v = Math.max(0, P.values[r][i] ?? 0);
        const h = Math.max(0.012, (v / P.max) * hMax);
        const base = parse(P.cell ? P.cell(r, i, v) : P.rows[r].color);
        const x0 = X(i) - (dx * 0.8) / 2;
        const x1 = X(i) + (dx * 0.8) / 2;
        const z0 = Z(r) - dz / 2;
        const z1 = Z(r) + dz / 2;
        const night = P.dim?.[i] ? 0.8 : 1;
        // The faces turned toward the camera: the front, and the side the sway shows.
        poly(
          [proj(x0, 0, z1), proj(x1, 0, z1), proj(x1, h, z1), proj(x0, h, z1)],
          shade(base, 0.78 * night),
        );
        const side = sy > 0 ? x0 : x1;
        poly(
          [
            proj(side, 0, z0),
            proj(side, 0, z1),
            proj(side, h, z1),
            proj(side, h, z0),
          ],
          shade(base, 0.52 * night),
        );
        poly(
          [proj(x0, h, z0), proj(x1, h, z0), proj(x1, h, z1), proj(x0, h, z1)],
          shade(base, 1.18 * night),
        );
        if (v / P.max > 0.55) {
          // A glow on the tall ones.
          const [gx, gy] = S(proj(X(i), h, Z(r)));
          const gr = g.createRadialGradient(gx, gy, 0, gx, gy, dx * fitK * 1.6);
          gr.addColorStop(0, shade(base, 1.2, 0.35));
          gr.addColorStop(1, shade(base, 1.2, 0));
          g.fillStyle = gr;
          g.fillRect(
            gx - dx * fitK * 2,
            gy - dx * fitK * 2,
            dx * fitK * 4,
            dx * fitK * 4,
          );
        }
      }
      // Level lines over the columns.
      for (const pl of planesAt) {
        const y = Math.min(hMax * 1.05, (pl.at / P.max) * hMax);
        const a = S(proj(px0, y, pz1));
        const b = S(proj(px1, y, pz1));
        g.setLineDash([6, 5]);
        g.strokeStyle = pl.color;
        g.lineWidth = 1.6;
        g.beginPath();
        g.moveTo(a[0], a[1]);
        g.lineTo(b[0], b[1]);
        g.stroke();
        g.setLineDash([]);
        g.font = `700 ${Math.max(10, W * 0.019)}px ${mono}`;
        g.textAlign = "right";
        // A dark halo keeps the label readable over the columns.
        g.lineJoin = "round";
        g.lineWidth = 4;
        g.strokeStyle = "rgba(4,6,12,0.85)";
        g.strokeText(pl.label.toUpperCase(), b[0] - 4, b[1] - 6);
        g.fillStyle = pl.color;
        g.fillText(pl.label.toUpperCase(), b[0] - 4, b[1] - 6);
      }
      // Row names down the left edge, hour ticks along the front.
      g.textBaseline = "alphabetic";
      g.font = `700 ${fs}px ${mono}`;
      P.rows.forEach((row, r) => {
        const [a, b] = S(proj(px0 - 0.02, 0, Z(r)));
        g.textAlign = "right";
        g.fillStyle = row.color;
        g.fillText(row.label.toUpperCase(), a - 8, b + fs * 0.35);
      });
      g.fillStyle = "rgba(255,255,255,0.62)";
      P.ticks.forEach((t, i) => {
        if (!t) return;
        const [a, b] = S(proj(X(i), 0, pz1 + 0.06));
        g.textAlign = "center";
        g.fillText(t, a, b + fs * 1.1);
      });
    };

    const tick = (now: number) => {
      if (visible) draw(now);
      if (!calm) raf = requestAnimationFrame(tick);
    };
    if (calm) draw(performance.now());
    else raf = requestAnimationFrame(tick);
    const again = () => draw(performance.now());
    const ro = new ResizeObserver(again);
    ro.observe(c);
    void document.fonts?.ready.then(again);
    const io = new IntersectionObserver(
      ([e]) => (visible = !!e?.isIntersecting),
    );
    io.observe(c);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
    };
    // The sway redraws every frame; a still view draws again when the values change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [calm, calm ? p : null]);

  return (
    <canvas
      ref={cv}
      data-live
      className={s.canvas}
      style={{ aspectRatio: String(p.aspect ?? 1.9) }}
      role="img"
      aria-label="A 3D chart of the values, row by row"
    />
  );
}
