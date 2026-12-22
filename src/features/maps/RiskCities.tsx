"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { City } from "@/lib/map/cityLabels";

/**
 * W6A: the bigger cities inside a risk area, labeled on the map the way broadcast outlooks do
 * (DALLAS, HOUSTON…): cities in the highest level first, then the biggest, kept apart so labels
 * never collide. Drawn in canvas units, so it works on the flat map and, read by `svgGeo`, as
 * native map text on every basemap.
 */
let cityList: Promise<City[]> | null = null;
export const loadCities = () =>
  (cityList ??= fetch("/api/maps/cities")
    .then((r) => (r.ok ? (r.json() as Promise<City[]>) : []))
    .catch(() => {
      cityList = null;
      return [];
    }));

export type RiskArea = { d: string; level: number };

export function RiskCities({
  areas,
  max = 5,
  minLevel = 1,
}: {
  /** The areas, any order; `level` ranks them (higher matters more). */
  areas: RiskArea[];
  max?: number;
  /** Areas under this level don't get cities (general thunder, say). */
  minLevel?: number;
}) {
  const [cities, setCities] = useState<City[] | null>(null);
  useEffect(() => {
    let live = true;
    void loadCities().then((c) => live && setCities(c));
    return () => {
      live = false;
    };
  }, []);
  // On a basemap a label is never drawn under 10 px, so on a phone it is bigger than the
  // flat map's; boxes grow by as much so labels still never touch there.
  const ref = useRef<SVGGElement>(null);
  const [grow, setGrow] = useState(1);
  useLayoutEffect(() => {
    // The SVG itself may be hidden under a basemap, so the frame's width is read.
    const w =
      ref.current?.closest("figure")?.clientWidth ||
      ref.current?.ownerSVGElement?.getBoundingClientRect().width;
    if (w) setGrow(Math.max(1, 10 / ((15 * w) / 975)));
  }, [cities]);
  const picked = useMemo(() => {
    if (!cities || !areas.length || typeof document === "undefined") return [];
    const g = document.createElement("canvas").getContext("2d");
    if (!g) return [];
    const zones = areas
      .filter((a) => a.level >= minLevel)
      .map((a) => ({ p: new Path2D(a.d), level: a.level }));
    if (!zones.length) return [];
    // The 150 biggest places are plenty to find a few in any area.
    const scored: { c: City; level: number; rank: number }[] = [];
    cities.slice(0, 300).forEach((c, rank) => {
      let level = 0;
      for (const z of zones)
        if (z.level > level && g.isPointInPath(z.p, c[1], c[2]))
          level = z.level;
      if (level) scored.push({ c, level, rank });
    });
    scored.sort((a, b) => b.level - a.level || a.rank - b.rank);
    // Each label's box (right of its dot, or left near the east edge); none may touch.
    const out: { c: City; right: boolean }[] = [];
    const boxes: number[][] = [];
    const boxOf = (c: City, right: boolean) => {
      const w = (c[0].length * 8.6 + 14) * grow;
      const h = 10 * grow;
      return right
        ? [c[1] - 5, c[2] - h, c[1] + w, c[2] + h]
        : [c[1] - w, c[2] - h, c[1] + 5, c[2] + h];
    };
    const hits = (b: number[]) =>
      boxes.some(
        (o) =>
          b[0] < o[2] + 6 &&
          b[2] + 6 > o[0] &&
          b[1] < o[3] + 4 &&
          b[3] + 4 > o[1],
      );
    for (const s of scored) {
      if (out.length >= max) break;
      for (const right of s.c[1] < 975 - 160 * grow
        ? [true, false]
        : [false, true]) {
        const b = boxOf(s.c, right);
        if (hits(b)) continue;
        boxes.push(b);
        out.push({ c: s.c, right });
        break;
      }
    }
    return out;
  }, [cities, areas, max, minLevel, grow]);
  return (
    <g aria-hidden ref={ref}>
      {picked.map(({ c: [name, x, y], right }) => {
        return (
          <g key={name}>
            <circle
              cx={x}
              cy={y}
              r={4.2}
              fill="#fff"
              stroke="#0b0c14"
              strokeWidth={1.6}
            />
            <text
              x={right ? x + 8 : x - 8}
              y={y + 5}
              textAnchor={right ? "start" : "end"}
              // A clean condensed bold (Barlow Condensed): broadcast weight, our own face.
              style={{
                fontFamily:
                  "var(--ff-barlowc), var(--font-display), sans-serif",
              }}
              fontSize={15}
              fontWeight={800}
              letterSpacing={0.7}
              fill="#fff"
              stroke="#0b0c14"
              strokeWidth={3.4}
              strokeOpacity={0.8}
              paintOrder="stroke"
            >
              {name.toUpperCase()}
            </text>
          </g>
        );
      })}
    </g>
  );
}
