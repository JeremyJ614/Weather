"use client";

import { useMemo } from "react";
import { sunPosition } from "@/lib/sky/astro";
import {
  above,
  compass,
  dayTrack,
  DEPTH,
  pathOf,
  peakAltitude,
  project,
  RISE,
  solstices,
} from "@/lib/sky/dome";
import { hms, sunDay } from "@/lib/weather/daylight";
import s from "./SunDome.module.css";

const W = 340;
const H = 218;
const CX = W / 2;
const CY = 168;
const R = 142;
const HIGH = "#f2a84a";
const LOW = "#7cc4ff";

const label = (ymd: string) =>
  new Date(`${ymd}T12:00:00Z`).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });

/**
 * The sun's path across your sky as a dome: today's arc glowing between the highest and the lowest
 * arc of the year, the sun riding its arc in real time (it moves once a minute). North is at the back.
 */
export function SunDome({
  lat,
  lon,
  today,
  now,
}: {
  lat: number;
  lon: number;
  /** Today's date at the place (YYYY-MM-DD) and the current instant (ms). */
  today: string;
  now: number;
}) {
  const arcs = useMemo(() => {
    const sol = solstices(Number(today.slice(0, 4)), lat);
    const mk = (ymd: string) => {
      const track = dayTrack(ymd, lat, lon, R);
      const up = above(track);
      return {
        ymd,
        up,
        peak: peakAltitude(track),
        len: hms(sunDay(lat, lon, ymd).dayMinutes),
      };
    };
    return { high: mk(sol.high), low: mk(sol.low), today: mk(today) };
  }, [lat, lon, today]);

  const sun = sunPosition(new Date(now), lat, lon);
  const at = project(sun.altitude, sun.azimuth, R);
  const up = sun.altitude >= 0;
  // The part of today's arc already travelled glows; the rest is dashed.
  const done = arcs.today.up.filter((p) => p.t <= now);
  const todo = arcs.today.up.filter((p) => p.t >= now - 600_000);
  const ring = (alt: number) => {
    const a = (alt * Math.PI) / 180;
    return {
      cy: CY - R * RISE * Math.sin(a),
      rx: R * Math.cos(a),
      ry: R * DEPTH * Math.cos(a),
    };
  };
  // The north to south line through the zenith, dotted, to give the dome its depth.
  const meridian = pathOf(
    [
      ...Array.from({ length: 19 }, (_, i) => project(i * 5, 180, R)),
      ...Array.from({ length: 19 }, (_, i) => project(90 - i * 5, 0, R)),
    ],
    CX,
    CY,
  );
  const out = (alt: number, az: number, push: number) => {
    const p = project(alt, az, R + push);
    return { x: CX + p.x, y: CY + p.y };
  };
  const rows = [
    { k: "high", c: HIGH, a: arcs.high, name: label(arcs.high.ymd) },
    { k: "today", c: "var(--accent)", a: arcs.today, name: "Today" },
    { k: "low", c: LOW, a: arcs.low, name: label(arcs.low.ymd) },
  ];
  return (
    <figure className={s.wrap}>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className={s.dome}
        role="img"
        aria-label={`The sun's path over the sky today, peaking ${Math.round(arcs.today.peak)} degrees up, between the highest arc on ${label(arcs.high.ymd)} and the lowest on ${label(arcs.low.ymd)}.${up ? ` The sun is now ${Math.round(sun.altitude)} degrees up in the ${compass(sun.azimuth)}.` : " The sun is below the horizon now."}`}
      >
        <defs>
          <radialGradient id="sd-sky" cx="50%" cy="100%" r="90%">
            <stop offset="0" stopColor="#f2a84a" stopOpacity="0.28" />
            <stop offset="0.55" stopColor="#3b4f9c" stopOpacity="0.2" />
            <stop offset="1" stopColor="#0a1030" stopOpacity="0.55" />
          </radialGradient>
          <filter id="sd-glow" x="-10%" y="-10%" width="120%" height="120%">
            <feGaussianBlur stdDeviation="3.2" />
          </filter>
        </defs>
        {/* the dome: an arch over a floor ellipse */}
        <path
          d={`M${CX - R},${CY} A${R},${R * RISE} 0 0 1 ${CX + R},${CY} A${R},${R * DEPTH} 0 0 1 ${CX - R},${CY} Z`}
          fill="url(#sd-sky)"
          className={s.shell}
        />
        <ellipse cx={CX} cy={CY} rx={R} ry={R * DEPTH} className={s.floor} />
        {[30, 60].map((alt) => {
          const g = ring(alt);
          return (
            <ellipse
              key={alt}
              cx={CX}
              cy={g.cy}
              rx={g.rx}
              ry={g.ry}
              className={s.ring}
            />
          );
        })}
        <path d={meridian} className={s.meridian} />
        {[
          ["N", 0],
          ["E", 90],
          ["S", 180],
          ["W", 270],
        ].map(([t, az]) => {
          const p = out(0, az as number, az === 0 || az === 180 ? 12 : 14);
          return (
            <text
              key={t}
              x={p.x}
              y={p.y + (az === 180 ? 7 : az === 0 ? -1 : 3)}
              textAnchor="middle"
              className={s.cardinal}
            >
              {t}
            </text>
          );
        })}
        {/* the year's highest and lowest arcs, then today's */}
        {rows
          .filter((r) => r.k !== "today")
          .map((r) => (
            <path
              key={r.k}
              d={pathOf(r.a.up, CX, CY)}
              fill="none"
              stroke={r.c}
              strokeWidth={1.6}
              strokeLinecap="round"
              opacity={0.7}
            />
          ))}
        <path
          d={pathOf(todo, CX, CY)}
          fill="none"
          stroke="var(--accent)"
          strokeWidth={2}
          strokeDasharray="2 5"
          strokeLinecap="round"
          opacity={0.7}
        />
        <path
          d={pathOf(done, CX, CY)}
          fill="none"
          stroke="var(--accent)"
          strokeWidth={7}
          strokeLinecap="round"
          filter="url(#sd-glow)"
          opacity={0.55}
        />
        <path
          d={pathOf(done, CX, CY)}
          fill="none"
          stroke="var(--accent)"
          strokeWidth={3}
          strokeLinecap="round"
        />
        {/* the sun, moving once a minute */}
        <g
          className={s.sun}
          style={{ transform: `translate(${CX + at.x}px, ${CY + at.y}px)` }}
          opacity={up ? 1 : 0.35}
        >
          <circle r={13} className={s.halo} />
          <circle r={6.5} fill="#fff6d6" />
        </g>
      </svg>
      <figcaption className={s.legend}>
        {rows.map((r) => (
          <span key={r.k}>
            <i style={{ background: r.c }} aria-hidden />
            <b>{r.name}</b>
            <small>
              {r.a.len.h} h {r.a.len.m} m, up to {Math.round(r.a.peak)}°
            </small>
          </span>
        ))}
        <p>
          {up
            ? `The sun is ${Math.round(sun.altitude)}° up in the ${compass(sun.azimuth)}.`
            : "The sun is below the horizon."}
        </p>
      </figcaption>
    </figure>
  );
}
