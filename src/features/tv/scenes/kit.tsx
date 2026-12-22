"use client";

import { lit as bright } from "@/lib/colors/lit";
import { unprojectShape } from "@/lib/map/usAlbers";
import t from "../Tv.module.css";
import s from "./Scenes.module.css";

export type Swatch = { label: string; color: string };

/** Glass legend card: a list for a few levels, a ramp for many. */
export function LegendCard({
  title,
  items,
  lit,
  foot,
  className = "",
}: {
  title: string;
  items: Swatch[];
  /** Levels present on the map (others dim); omit to light them all. */
  lit?: Set<string>;
  foot?: React.ReactNode;
  className?: string;
}) {
  const ramp = items.length > 7;
  return (
    <div className={`${t.card} ${s.legend} ${className}`}>
      <div className={t.cardHead}>{title}</div>
      {ramp ? (
        <div className={s.ramp}>
          {items.map((x, i) => (
            <div
              key={x.label + i}
              style={{ opacity: !lit || lit.has(x.label) ? 1 : 0.3 }}
            >
              <i style={{ ["--c" as string]: x.color }} />
              {(i === 0 ||
                i === items.length - 1 ||
                i % Math.ceil(items.length / 4) === 0) && (
                <span>{x.label}</span>
              )}
            </div>
          ))}
        </div>
      ) : (
        <div className={s.list}>
          {items.map((x, i) => (
            <div
              key={x.label + i}
              className={s.item}
              style={{
                ["--c" as string]: x.color,
                ["--t" as string]: bright(x.color),
                opacity: !lit || lit.has(x.label) ? 1 : 0.35,
                animationDelay: `${0.3 + i * 0.07}s`,
              }}
            >
              <i />
              <span>
                <b>{x.label}</b>
              </span>
            </div>
          ))}
        </div>
      )}
      {foot && <div className={s.foot}>{foot}</div>}
    </div>
  );
}

/** "M x y L x y … Z" paths on our Albers canvas back to lon/lat rings. */
export function pathRings(d: string): [number, number][][] {
  const rings: [number, number][][] = [];
  let cur: [number, number][] = [];
  const re = /([MLZ])\s*(-?[\d.]+)?[ ,]?(-?[\d.]+)?/gi;
  for (let m = re.exec(d); m; m = re.exec(d)) {
    const c = m[1].toUpperCase();
    if (c === "Z") {
      if (cur.length) rings.push(cur);
      cur = [];
      continue;
    }
    if (c === "M" && cur.length) {
      rings.push(cur);
      cur = [];
    }
    if (m[2] === undefined || m[3] === undefined) continue;
    cur.push([Number(m[2]), Number(m[3])]);
  }
  if (cur.length) rings.push(cur);
  const r3 = (n: number) => Math.round(n * 1000) / 1000;
  return rings.map((r) => unprojectShape(r).map((p) => [r3(p.lon), r3(p.lat)]));
}

export const lineFeature = (d: string, props: object) => ({
  type: "Feature",
  properties: props,
  geometry: { type: "MultiLineString", coordinates: pathRings(d) },
});

export const polyFeature = (d: string, props: object) => {
  const rings = pathRings(d).filter((r) => r.length >= 3);
  for (const r of rings) {
    const [a, b] = [r[0], r[r.length - 1]];
    if (a[0] !== b[0] || a[1] !== b[1]) r.push(a);
  }
  return {
    type: "Feature",
    properties: props,
    geometry: { type: "MultiPolygon", coordinates: rings.map((r) => [r]) },
  };
};
