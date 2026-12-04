"use client";

import { useEffect, useRef } from "react";
import { MAP_W, MAP_H } from "@/lib/map/usAlbers";
import { tvc } from "@/lib/tv/colors";
import { useColors, useFeed } from "../core";
import s from "./Albers.module.css";

type Base = { states: { id: string; d: string }[]; nation: string };

/**
 * A national map on our Albers canvas (975×610), drawn once on a canvas and tilted in 3D with a
 * slow drift (transform only): the TV look for data that lives on that canvas (climatology).
 */
export function AlbersPanel({
  draw,
  label,
  className = "",
  deps = [],
}: {
  draw: (g: CanvasRenderingContext2D) => void;
  label: string;
  className?: string;
  deps?: unknown[];
}) {
  const cv = useRef<HTMLCanvasElement>(null);
  const { data: base } = useFeed<Base>("/api/maps/base", 86_400_000);
  const colors = useColors();
  const land = tvc(colors, "tv:land");
  const gold = tvc(colors, "tv:gold");
  useEffect(() => {
    const c = cv.current;
    if (!c || !base) return;
    const k = Math.min(2, devicePixelRatio || 1);
    c.width = MAP_W * k;
    c.height = MAP_H * k;
    const g = c.getContext("2d")!;
    g.setTransform(k, 0, 0, k, 0, 0);
    g.clearRect(0, 0, MAP_W, MAP_H);
    const nation = new Path2D(base.nation);
    g.fillStyle = land;
    g.fill(nation);
    g.save();
    g.clip(nation);
    draw(g);
    g.restore();
    g.strokeStyle = "rgba(205,191,154,0.35)";
    g.lineWidth = 0.6;
    for (const st of base.states) g.stroke(new Path2D(st.d));
    g.shadowColor = gold;
    g.shadowBlur = 10;
    g.strokeStyle = gold;
    g.lineWidth = 1.3;
    g.stroke(nation);
    // Redrawn when the data arrives.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base, land, gold, ...deps]);
  return (
    <figure className={`${s.panel} ${className}`}>
      <div className={s.tilt}>
        <canvas ref={cv} className={s.canvas} aria-label={label} role="img" />
      </div>
      <figcaption className={s.cap}>{label}</figcaption>
    </figure>
  );
}
