"use client";

import { useId, type PointerEvent } from "react";
import { beamFeet } from "@/lib/radar/live2";
import s from "./Site.module.css";

const [W, H] = [360, 172];
const [L, R, T, B] = [30, 8, 10, 20];
const FAR = 140;
const HIGH = 60_000;
const X = (mi: number) => L + (mi / FAR) * (W - L - R);
const Y = (ft: number) => H - B - (ft / HIGH) * (H - T - B);

/** A beam's path across the chart, up to its top edge. */
function path(tilt: number) {
  const out: [number, number][] = [[X(0), Y(0)]];
  for (let mi = 4; mi <= FAR; mi += 4) {
    const ft = beamFeet(mi, tilt);
    out.push([X(mi), Y(ft)]);
    if (ft > HIGH * 1.2) break;
  }
  return out;
}
const line = (p: [number, number][]) =>
  p
    .map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`)
    .join("");

/**
 * The radar's beams from the side, as they climb away from it: how high each tilt looks over
 * your place and over the storms. Tap a beam to look along it. The antenna's own tilt sends out
 * a pulse.
 */
export function Fan({
  tilts,
  tilt,
  antenna,
  place,
  onTilt,
}: {
  tilts: number[];
  tilt: number;
  antenna: number | null;
  place: { label: string; miles: number } | null;
  onTilt: (t: number) => void;
}) {
  const id = useId();
  const here = place && place.miles <= FAR - 4 ? place : null;
  const ft = here ? beamFeet(here.miles, tilt) : 0;
  const up = here && ft < HIGH * 0.97;
  const lit = path(tilt);
  const wedge = [
    ...path(Math.max(0.03, tilt - 0.47)),
    ...path(tilt + 0.47).reverse(),
  ];
  const tap = (e: PointerEvent<SVGSVGElement>) => {
    const b = e.currentTarget.getBoundingClientRect();
    const mi = ((((e.clientX - b.left) / b.width) * W - L) / (W - L - R)) * FAR;
    const at =
      ((H - B - ((e.clientY - b.top) / b.height) * H) * HIGH) / (H - T - B);
    if (mi < 6) return;
    onTilt(
      tilts.reduce((a, c) =>
        Math.abs(beamFeet(mi, c) - at) < Math.abs(beamFeet(mi, a) - at) ? c : a,
      ),
    );
  };
  // The pulse flies along the antenna's beam to where it leaves the chart.
  const beam = antenna === null ? null : path(antenna).at(-1)!;
  const name = place?.label.split(",")[0] ?? "";
  const right = here && X(here.miles) > W - 96;
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className={s.fan}
      onPointerUp={tap}
      role="img"
      aria-label={
        here
          ? `Side view of the radar's beams. The ${tilt} degree tilt passes ${Math.round(ft / 100) * 100} feet over ${name}.`
          : "Side view of the radar's beams climbing away from it."
      }
    >
      <defs>
        <linearGradient id={`${id}b`} x1="0" x2="1">
          <stop offset="0" stopColor="var(--accent)" stopOpacity="0.75" />
          <stop offset="1" stopColor="var(--accent)" stopOpacity="0.1" />
        </linearGradient>
        <linearGradient id={`${id}s`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#7fa8ff" stopOpacity="0.02" />
          <stop offset="1" stopColor="#7fa8ff" stopOpacity="0.13" />
        </linearGradient>
        <clipPath id={`${id}c`}>
          <rect x={L} y={T} width={W - L - R} height={H - T - B + 1} />
        </clipPath>
      </defs>
      <rect
        x={L}
        y={T}
        width={W - L - R}
        height={H - T - B}
        rx="6"
        fill={`url(#${id}s)`}
      />
      {[20, 40, 60].map((k) => (
        <g key={k}>
          <line
            x1={L}
            x2={W - R}
            y1={Y(k * 1000)}
            y2={Y(k * 1000)}
            className={s.rule}
          />
          <text x={L - 5} y={Y(k * 1000) + 3} textAnchor="end">
            {k}k
          </text>
        </g>
      ))}
      <text x={L - 5} y={Y(0) + 3} textAnchor="end">
        ft
      </text>
      {[50, 100].map((mi) => (
        <g key={mi}>
          <line x1={X(mi)} x2={X(mi)} y1={T} y2={Y(0)} className={s.rule} />
          <text x={X(mi)} y={H - 7} textAnchor="middle">
            {mi} mi
          </text>
        </g>
      ))}
      <g clipPath={`url(#${id}c)`}>
        {tilts.map((t) => (
          <path key={t} d={line(path(t))} className={s.ray} />
        ))}
        <path d={`${line(wedge)}Z`} fill={`url(#${id}b)`} />
        <path d={line(lit)} className={s.beam} />
        {beam && (
          <circle
            key={antenna}
            r="3"
            cx={X(0)}
            cy={Y(0)}
            className={s.pulse}
            style={
              {
                "--dx": `${beam[0] - X(0)}px`,
                "--dy": `${beam[1] - Y(0)}px`,
              } as React.CSSProperties
            }
          />
        )}
      </g>
      <line x1={L} x2={W - R} y1={Y(0)} y2={Y(0)} className={s.ground} />
      <circle cx={X(0)} cy={Y(0)} r="4" className={s.dish} />
      {here && (
        <g>
          <line
            x1={X(here.miles)}
            x2={X(here.miles)}
            y1={Y(0)}
            y2={up ? Y(ft) : T}
            className={s.mast}
          />
          <circle cx={X(here.miles)} cy={Y(0)} r="3.5" className={s.home} />
          {up && (
            <circle cx={X(here.miles)} cy={Y(ft)} r="4.5" className={s.cross} />
          )}
          <g
            transform={`translate(${X(here.miles) + (right ? -9 : 9)} ${
              up ? Math.min(Y(0) - 26, Math.max(T + 14, Y(ft) - 16)) : T + 16
            })`}
            textAnchor={right ? "end" : "start"}
          >
            <text className={s.feet}>
              {up
                ? `${(Math.round(ft / 100) * 100).toLocaleString("en-US")} ft`
                : "Over 60,000 ft"}
            </text>
            <text y="12" className={s.over}>
              over {name}
            </text>
          </g>
        </g>
      )}
    </svg>
  );
}
