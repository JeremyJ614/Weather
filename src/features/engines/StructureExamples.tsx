"use client";

import { pick, type Colors } from "@/lib/colors/pick";
import { FIELD_BANDS } from "@/lib/engines/colors";
import s from "./Structure.module.css";

/** Drawn examples of each Storm Structure level (W2-24), lit in the level's color. */
const SHAPES = [
  // Hazy: a soft blob behind haze.
  <g key="h">
    <ellipse cx="60" cy="40" rx="42" ry="22" className={s.cloud} />
    <rect x="0" y="34" width="120" height="40" className={s.haze} />
  </g>,
  // Visible: anvil and a clear base.
  <g key="v">
    <path d="M18 30 Q60 8 104 28 L92 32 Q60 26 30 34 Z" className={s.cloud} />
    <path d="M44 34 Q60 30 76 34 L72 56 Q60 60 48 56 Z" className={s.cloud} />
    <path d="M40 58 H80" className={s.base} />
  </g>,
  // Photogenic: striated updraft.
  <g key="p">
    <path d="M14 22 Q60 4 108 20 L96 26 Q60 18 26 28 Z" className={s.cloud} />
    {[0, 1, 2, 3].map((k) => (
      <ellipse
        key={k}
        cx="60"
        cy={34 + k * 7}
        rx={28 - k * 3}
        ry="4"
        className={s.band}
        style={{ animationDelay: `${k * 0.25}s` }}
      />
    ))}
    <path d="M44 62 Q60 66 76 62" className={s.base} />
  </g>,
  // Mothership: stacked plates, spinning.
  <g key="m">
    <g className={s.spin}>
      {[0, 1, 2, 3, 4].map((k) => (
        <ellipse
          key={k}
          cx="60"
          cy={22 + k * 9}
          rx={46 - k * 6}
          ry={6 - k * 0.5}
          className={s.band}
          style={{ animationDelay: `${k * 0.2}s` }}
        />
      ))}
    </g>
    <path d="M38 66 Q60 72 82 66" className={s.base} />
  </g>,
];

export default function StructureExamples({
  colors,
}: {
  colors: Colors | undefined;
}) {
  const b = FIELD_BANDS.structure;
  return (
    <div className={s.row} aria-label="What each level looks like">
      {b.labels.map((l, i) => (
        <figure
          key={l}
          className={s.card}
          style={{
            ["--c" as string]: pick(
              colors,
              `engine:structure:${i}`,
              b.colors[i],
            ),
            ["--i" as string]: i,
          }}
        >
          <svg viewBox="0 0 120 76" aria-hidden>
            <defs>
              <linearGradient id={`sky${i}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="var(--c)" stopOpacity=".05" />
                <stop offset="1" stopColor="var(--c)" stopOpacity=".35" />
              </linearGradient>
            </defs>
            <rect width="120" height="76" fill={`url(#sky${i})`} />
            {SHAPES[i]}
          </svg>
          <figcaption>{l}</figcaption>
        </figure>
      ))}
    </div>
  );
}
