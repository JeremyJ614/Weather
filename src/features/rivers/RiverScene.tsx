"use client";

import { useId } from "react";
import type { Gauge, Level } from "@/lib/rivers/data";
import { MARKS, ft, levelAt, limits, waterline } from "@/lib/rivers/read";
import s from "./RiverScene.module.css";

/**
 * One river cut across: its gauge board, the bank, a street and a house, with the water at the
 * height it really is against this gauge's own flood levels. Flood stage is the top of the bank,
 * moderate flooding is the street, major is the front door, which is what the National Weather
 * Service means by them. The water rides on a transform, so it glides when the height changes.
 */
const W = 400;
const H = 250;
const TOP = 46;
const BED = 226;
const yOf = (f: number) => BED - (BED - TOP) * f;
const BANK = yOf(MARKS.minor);
const ROAD = yOf(MARKS.moderate);
const DOOR = yOf(MARKS.major);

/** The ground: left bank, channel, right bank, meadow, street, house plot. */
const GROUND = `M0,${H}V${DOOR - 14}L16,${DOOR - 12}C34,${DOOR - 8} 40,${BANK + 6} 52,${BED - 34}C62,${BED - 10} 78,${BED - 2} 104,${BED}C132,${BED + 3} 150,${BED + 1} 170,${BED - 8}C190,${BED - 20} 196,${BANK + 18} 210,${BANK}L262,${BANK - 5}C270,${BANK - 7} 274,${ROAD + 2} 284,${ROAD}L326,${ROAD}C334,${ROAD - 1} 338,${DOOR + 2} 346,${DOOR}L${W},${DOOR}V${H}Z`;
const EDGE = GROUND.replace(/^M0,\d+V/, "M0,").replace(/V\d+Z$/, "");
/** Where each level's line meets the ground. */
const REACH: Record<Exclude<Level, "normal">, number> = {
  action: 203,
  minor: 212,
  moderate: 284,
  major: 346,
};
const NAME: Record<Exclude<Level, "normal">, string> = {
  action: "Action",
  minor: "Flood",
  moderate: "Moderate",
  major: "Major",
};

const wave = (amp: number, len: number, y = 0) => {
  let d = `M${-len * 2},${y}`;
  for (let x = -len * 2; x < W + len * 2; x += len)
    d += `q${len / 4},${-amp} ${len / 2},0t${len / 2},0`;
  return `${d}V${H}H${-len * 2}Z`;
};
const SWELL = wave(5, 120);
const RIPPLE = wave(3, 72);

export function RiverScene({
  g,
  stage,
  crest,
  low,
  c,
  trend,
}: {
  g: Pick<
    Gauge,
    "action" | "flood" | "moderate" | "major" | "units" | "name" | "river"
  >;
  stage: number;
  /** The forecast crest, drawn as a dashed line when it is higher than now. */
  crest?: { stage: number; when: string } | null;
  /** The lowest reading held, for a river well under its banks. */
  low?: number | null;
  /** A level's color. */
  c: (level: string) => string;
  trend?: "rising" | "falling" | "steady" | null;
}) {
  const id = useId().replace(/[^a-z0-9]/gi, "");
  const list = limits(g);
  const level = levelAt(g, stage);
  const tone = c(level ?? "normal");
  const y = yOf(waterline(g, stage, low));
  const cy = crest ? yOf(waterline(g, crest.stage, low)) : 0;
  const door = y <= DOOR + 1;
  // Labels keep 13 units apart so two levels close together both read.
  const tags = list
    .map((m) => ({ ...m, y: yOf(MARKS[m.k as keyof typeof MARKS]) }))
    .reverse();
  const said = level
    ? list.length && level === "normal"
      ? "within its banks"
      : `at ${NAME[level as keyof typeof NAME]?.toLowerCase() ?? ""} ${level === "action" ? "stage" : level === "minor" ? "stage" : "flooding"}`
    : "with no flood stage set";
  return (
    <svg
      className={s.scene}
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label={`${g.river || g.name}: ${ft(stage)} ${g.units}, ${said}`}
      style={{ ["--c" as string]: tone }}
    >
      <defs>
        <linearGradient id={`${id}s`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#070a16" />
          <stop offset="0.62" stopColor="#141d38" />
          <stop offset="1" stopColor="#24304d" />
        </linearGradient>
        <linearGradient id={`${id}w`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#4aa8e0" stopOpacity="0.92" />
          <stop offset="0.22" stopColor="#1f6fae" stopOpacity="0.94" />
          <stop offset="1" stopColor="#0a2a52" stopOpacity="0.98" />
        </linearGradient>
        <linearGradient id={`${id}g`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#24302a" />
          <stop offset="1" stopColor="#0b0f12" />
        </linearGradient>
        <radialGradient id={`${id}l`}>
          <stop offset="0" stopColor="#ffd27a" stopOpacity="0.75" />
          <stop offset="1" stopColor="#ffd27a" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width={W} height={H} fill={`url(#${id}s)`} />
      {[
        [30, 20, 0.9],
        [88, 34, 0.6],
        [134, 14, 0.8],
        [196, 28, 0.5],
        [232, 10, 0.9],
        [284, 24, 0.6],
        [330, 12, 0.8],
        [372, 30, 0.5],
      ].map(([x, yy, r]) => (
        <circle key={x} cx={x} cy={yy} r={r} fill="#dfe8ff" opacity={0.7} />
      ))}
      <path
        d={`M0,${ROAD - 8}C60,${ROAD - 40} 120,${ROAD - 18} 180,${ROAD - 34}S300,${ROAD - 44} ${W},${ROAD - 26}V${H}H0Z`}
        fill="#18233c"
      />
      <path
        d={`M0,${BANK - 6}C70,${BANK - 30} 150,${BANK - 14} 220,${BANK - 24}S340,${BANK - 30} ${W},${BANK - 18}V${H}H0Z`}
        fill="#111a2c"
      />
      <Trees />
      {/* A street light over the street, and a house on its plot. */}
      <g>
        <circle cx={300} cy={ROAD - 30} r={22} fill={`url(#${id}l)`} />
        <path
          d={`M313,${ROAD}V${ROAD - 30}h-12`}
          fill="none"
          stroke="#8492ad"
          strokeWidth={1.6}
        />
        <circle cx={301} cy={ROAD - 29} r={2.4} fill="#ffe2a3" />
      </g>
      <g>
        <path
          d={`M352,${DOOR}V${DOOR - 26}h38v26Z`}
          fill="#2c3550"
          stroke="#4b5878"
          strokeWidth={0.8}
        />
        <path
          d={`M347,${DOOR - 25}L371,${DOOR - 43}L395,${DOOR - 25}Z`}
          fill="#3b2f3c"
        />
        <rect
          x={367}
          y={DOOR - 15}
          width={8}
          height={15}
          rx={0.8}
          fill="#141a2b"
        />
        <rect
          x={356}
          y={DOOR - 19}
          width={7.5}
          height={7.5}
          fill={door ? "#5d6b8c" : "#ffd27a"}
        />
        <rect
          x={379}
          y={DOOR - 19}
          width={7.5}
          height={7.5}
          fill={door ? "#5d6b8c" : "#ffd27a"}
        />
      </g>
      {/* The water, in front of what it covers and behind the ground. */}
      <g className={s.level} style={{ transform: `translateY(${y}px)` }}>
        <path className={s.swell} d={SWELL} fill="#3d93cc" opacity={0.4} />
        <path className={s.ripple} d={RIPPLE} fill={`url(#${id}w)`} />
        <g className={s.boat}>
          <path d="M146,-1.5h28l-5,7h-18Z" fill="#c9d3e6" />
          <path d="M160,-3V-17l9,12Z" fill="#eef3ff" opacity={0.92} />
        </g>
      </g>
      <path d={GROUND} fill={`url(#${id}g)`} />
      <path
        d={EDGE}
        fill="none"
        stroke="#6f8a6a"
        strokeWidth={1.4}
        opacity={0.8}
      />
      <path
        d={`M286,${ROAD + 0.4}H324`}
        stroke="#a9b4c8"
        strokeWidth={3}
        strokeLinecap="round"
      />
      <path
        d={`M290,${ROAD + 0.4}H322`}
        stroke="#f4d774"
        strokeWidth={0.9}
        strokeDasharray="4 4"
      />
      {/* The gauge board in the river, and each level's line out to what it reaches. */}
      {tags.map((m) => (
        <line
          key={m.k}
          x1={78}
          x2={REACH[m.k as keyof typeof REACH]}
          y1={m.y}
          y2={m.y}
          stroke={c(m.k)}
          strokeWidth={stage >= m.v ? 1.5 : 1}
          strokeDasharray="3 4"
          opacity={stage >= m.v ? 0.95 : 0.6}
        />
      ))}
      <Board />
      {tags.map((m) => (
        <text
          key={m.k}
          className={s.tag}
          x={82}
          y={m.y - 3.4}
          fill={c(m.k)}
          opacity={stage >= m.v ? 1 : 0.86}
        >
          {NAME[m.k as keyof typeof NAME]} {ft(m.v)}
        </text>
      ))}
      {crest && Math.abs(cy - y) > 3 && (
        <g className={s.crest}>
          <line x1={150} x2={352} y1={cy} y2={cy} />
          <text x={250} y={cy - 4}>
            Crest {ft(crest.stage)} · {crest.when}
          </text>
        </g>
      )}
      <g className={s.level} style={{ transform: `translateY(${y}px)` }}>
        <line x1={52} x2={82} y1={0} y2={0} stroke={tone} strokeWidth={2.4} />
        <g className={s.now} transform="translate(0,14)">
          <rect x={150} y={0} width={86} height={26} rx={13} />
          <text x={193} y={18}>
            {ft(stage)} <tspan>{g.units}</tspan>
          </text>
          {trend && trend !== "steady" && (
            <path
              className={trend === "rising" ? s.up : s.down}
              d={
                trend === "rising"
                  ? "M246,17l6,-7l6,7M246,24l6,-7l6,7"
                  : "M246,9l6,7l6,-7M246,2l6,7l6,-7"
              }
            />
          )}
        </g>
      </g>
    </svg>
  );
}

/** The ruler the river is read on. */
function Board() {
  const ticks = Array.from({ length: 19 }, (_, i) => TOP - 4 + i * 10);
  return (
    <g>
      <rect
        x={56}
        y={TOP - 10}
        width={18}
        height={BED - TOP + 14}
        rx={1.5}
        fill="#e9eef8"
      />
      {ticks.map((y, i) => (
        <rect
          key={y}
          x={56}
          y={y}
          width={i % 2 ? 7 : 12}
          height={2.6}
          fill="#1a2136"
        />
      ))}
    </g>
  );
}

function Trees() {
  const one = (x: number, y: number, k: number) => (
    <g key={`${x}`} transform={`translate(${x},${y}) scale(${k})`}>
      <rect x={-1.2} y={-6} width={2.4} height={7} fill="#3a2e2a" />
      <path d="M0,-34L9,-16H5L11,-5H-11L-5,-16H-9Z" fill="#1f3d33" />
      <path d="M0,-34L9,-16H5L11,-5H0Z" fill="#2a5143" />
    </g>
  );
  return (
    <g>
      {one(10, DOOR - 11, 1)}
      {one(24, DOOR - 9, 0.74)}
      {one(228, BANK, 0.86)}
      {one(246, BANK - 3, 0.62)}
    </g>
  );
}
