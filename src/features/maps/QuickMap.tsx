"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { StyleId } from "@/features/map/styles/types";
import { project } from "@/lib/map/usAlbers";
import type { GeoIn } from "./geoWork";
import {
  CONUS,
  boxBounds,
  camFor,
  camPlace,
  conusPad,
  drawQuick,
  landOf,
  listGeo,
  listVec,
  paperOf,
  type Box,
  type Cam,
} from "./quick";
import type { SvgGeo } from "./svgGeo";
import s from "./UsMap.module.css";

/** The national map's first drawing (`quick.ts`), over the real one until that is ready. */
export function QuickMap({
  base,
  geo,
  vec,
  style,
  box,
  gone,
  waits,
  onDrawn,
  onTap,
}: {
  base: { nation: string; states: { d: string }[] } | null;
  geo?: GeoIn | null;
  vec?: SvgGeo | null;
  style: StyleId;
  /** The part of the canvas in view; the lower 48 without one. */
  box?: Box;
  /** The real map is drawn: fade out, and stop drawing. */
  gone: boolean;
  /** Something is already shown in its place, so stay clear until there is data to draw. */
  waits?: boolean;
  /** Hears that the page's data is on screen. */
  onDrawn?: () => void;
  onTap?: (x: number, y: number, px: number) => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const cam = useRef<Cam | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const land = useMemo(() => (base ? landOf(base) : null), [base]);
  const items = useMemo(
    () => (gone ? [] : vec ? listVec(vec) : geo ? listGeo(geo) : []),
    [gone, vec, geo],
  );
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(() =>
      setSize((z) =>
        z.w === el.clientWidth && z.h === el.clientHeight
          ? z
          : { w: el.clientWidth, h: el.clientHeight },
      ),
    );
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const heard = useRef(onDrawn);
  useEffect(() => {
    heard.current = onDrawn;
  });
  const [bx, by, bw] = box ? [box.x, box.y, box.w] : [0, 0, 0];
  useEffect(() => {
    const el = ref.current;
    // The last frame stays put while it fades.
    if (!el || gone || !size.w || !size.h || (waits && !items.length)) return;
    const k = Math.min(3, window.devicePixelRatio || 1);
    el.width = Math.round(size.w * k);
    el.height = Math.round(size.h * k);
    const g = el.getContext("2d");
    if (!g) return;
    g.scale(k, k);
    cam.current = bw
      ? camFor(boxBounds({ x: bx, y: by, w: bw }), size.w, size.h)
      : camFor(CONUS, size.w, size.h, conusPad(size.w));
    drawQuick(g, cam.current, paperOf(style), land, items);
    if (!items.length || !land) return;
    // After the frame that shows it, so whatever starts next can't hold it back.
    let t = 0;
    const raf = requestAnimationFrame(() => {
      t = window.setTimeout(() => heard.current?.());
    });
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(t);
    };
  }, [size, land, items, style, gone, waits, bx, by, bw]);
  return (
    <canvas
      ref={ref}
      className={s.quick}
      data-quick
      data-gone={gone || undefined}
      aria-hidden
      onClick={(e) => {
        const c = cam.current;
        if (!c || !onTap) return;
        const r = e.currentTarget.getBoundingClientRect();
        const spot = (dx: number) => {
          const p = camPlace(c, e.clientX - r.left + dx, e.clientY - r.top);
          return project(p.lon, p.lat);
        };
        const [a, b] = [spot(0), spot(10)];
        onTap(a.x, a.y, Math.hypot(b.x - a.x, b.y - a.y) / 10);
      }}
    />
  );
}
