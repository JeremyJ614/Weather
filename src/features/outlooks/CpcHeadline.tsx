"use client";

import { useMemo } from "react";
import type { Layer } from "@/features/maps/useLayer";
import s from "./CpcPanel.module.css";

/**
 * W6C: the outlook in one line, the way a broadcast leads with it ("Warmer than normal favored
 * across the East"), with how much of the lower 48 leans each way. Read from the map's own
 * polygons: their color says which way (red/orange warm, blue cold; green wet, brown dry) and
 * their area (shoelace, canvas units) how much.
 */
const CONUS_AREA = 333_000; // the lower 48 in canvas units (measured from /api/maps/base)

function hue(hex: string) {
  const n = parseInt(hex.replace("#", "").slice(0, 6), 16);
  const r = ((n >> 16) & 255) / 255,
    g = ((n >> 8) & 255) / 255,
    b = (n & 255) / 255;
  const max = Math.max(r, g, b),
    min = Math.min(r, g, b),
    d = max - min;
  if (d < 0.08) return { h: -1 }; // grey: near normal
  const h =
    max === r
      ? ((g - b) / d) % 6
      : max === g
        ? (b - r) / d + 2
        : (r - g) / d + 4;
  return { h: (h * 60 + 360) % 360 };
}

function areaOf(d: string) {
  let a = 0;
  let cx = 0,
    cy = 0;
  for (const ring of d.split(/(?=M)/)) {
    const pts = [...ring.matchAll(/(-?[\d.]+)[ ,](-?[\d.]+)/g)].map((m) => [
      +m[1],
      +m[2],
    ]);
    let r = 0;
    for (let i = 0; i < pts.length; i++) {
      const [x0, y0] = pts[i];
      const [x1, y1] = pts[(i + 1) % pts.length];
      r += x0 * y1 - x1 * y0;
    }
    r = Math.abs(r) / 2;
    a += r;
    const mx = pts.reduce((t, p) => t + p[0], 0) / (pts.length || 1);
    const my = pts.reduce((t, p) => t + p[1], 0) / (pts.length || 1);
    cx += mx * r;
    cy += my * r;
  }
  return { a, cx: a ? cx / a : 0, cy: a ? cy / a : 0 };
}

const region = (x: number, y: number) => {
  const ew =
    x < 330
      ? "West"
      : x < 560
        ? "Plains"
        : x < 720
          ? "Midwest and South"
          : "East";
  if (ew === "Plains") return y < 300 ? "northern Plains" : "southern Plains";
  if (ew === "East") return y < 260 ? "Northeast" : "Southeast";
  return ew;
};

export function CpcHeadline({ layer, temp }: { layer: Layer; temp: boolean }) {
  const r = useMemo(() => {
    const side = {
      up: { a: 0, x: 0, y: 0 },
      down: { a: 0, x: 0, y: 0 },
      mid: { a: 0, x: 0, y: 0 },
    };
    for (const p of layer.polys) {
      const { h } = hue(p.c);
      const { a, cx, cy } = areaOf(p.d);
      const k =
        h < 0
          ? "mid"
          : temp
            ? h < 70 || h > 300
              ? "up"
              : "down"
            : h >= 70 && h < 170
              ? "up"
              : h < 70 || h > 300
                ? "down"
                : "mid";
      const t = side[k as keyof typeof side];
      t.x += cx * a;
      t.y += cy * a;
      t.a += a;
    }
    const pct = (a: number) =>
      Math.min(100, Math.round((a / CONUS_AREA) * 100));
    const where = (t: { a: number; x: number; y: number }) =>
      t.a ? region(t.x / t.a, t.y / t.a) : "";
    return {
      up: pct(side.up.a),
      down: pct(side.down.a),
      mid: pct(side.mid.a),
      upAt: where(side.up),
      downAt: where(side.down),
    };
  }, [layer, temp]);
  const [upW, downW] = temp ? ["Warmer", "Colder"] : ["Wetter", "Drier"];
  const lead =
    r.up >= r.down
      ? r.up
        ? `${upW} than normal favored, most of all across the ${r.upAt}`
        : "No strong lean either way"
      : `${downW} than normal favored, most of all across the ${r.downAt}`;
  const second =
    r.up >= r.down
      ? r.down > 6
        ? `${downW} in the ${r.downAt}.`
        : ""
      : r.up > 6
        ? `${upW} in the ${r.upAt}.`
        : "";
  return (
    <section className={s.head} data-kind={temp ? "temp" : "precip"}>
      <p className={s.headKick}>The takeaway</p>
      <h3 className={s.headLine}>{lead}.</h3>
      {second && <p className={s.headSub}>{second}</p>}
      <div
        className={s.shares}
        role="img"
        aria-label={`${upW} ${r.up}%, near normal ${r.mid}%, ${downW.toLowerCase()} ${r.down}% of the lower 48`}
      >
        <span className={s.up} style={{ flexGrow: r.up || 0.01 }} />
        <span className={s.mid} style={{ flexGrow: r.mid || 0.01 }} />
        <span className={s.down} style={{ flexGrow: r.down || 0.01 }} />
        <span
          className={s.eq}
          style={{ flexGrow: Math.max(0.01, 100 - r.up - r.down - r.mid) }}
        />
      </div>
      <ul className={s.shareKey}>
        <li className={s.kUp}>
          {upW} {r.up}%
        </li>
        <li className={s.kMid}>Near normal {r.mid}%</li>
        <li className={s.kDown}>
          {downW} {r.down}%
        </li>
        <li>Equal chances {Math.max(0, 100 - r.up - r.down - r.mid)}%</li>
      </ul>
    </section>
  );
}
