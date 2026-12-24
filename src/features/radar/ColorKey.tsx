"use client";

import type { CSSProperties } from "react";
import s from "./ColorKey.module.css";

export type KeyPin = {
  /** Where it sits, 0 to 1. */
  at: number;
  text: string;
  kind: "top" | "here";
};

/**
 * A map's color key: a lit, slim ramp with its numbers written where they fall, and pins for the
 * strongest value on the map (above) and the reading at your place (below).
 */
export function ColorKey({
  colors,
  ticks,
  unit,
  pins = [],
  label,
}: {
  colors: string[];
  /** Each number and where it sits, 0 to 1. */
  ticks: { at: number; text: string }[];
  unit: string;
  pins?: KeyPin[];
  label: string;
}) {
  const ramp = `linear-gradient(90deg, ${colors.join(", ")})`;
  return (
    <figure className={s.key} aria-label={label}>
      <div className={s.track} style={{ "--ramp": ramp } as CSSProperties}>
        <i className={s.glow} aria-hidden />
        <i className={s.bar} aria-hidden />
        {pins.map((p) => (
          <span
            key={p.kind}
            className={p.kind === "top" ? s.top : s.here}
            style={{ "--at": `${p.at * 100}%` } as CSSProperties}
          >
            <b
              // The words stay inside the bar's ends.
              style={{ "--pull": `${-p.at * 100}%` } as CSSProperties}
            >
              {p.text}
            </b>
          </span>
        ))}
      </div>
      <div className={s.ticks} aria-hidden>
        {ticks.map((t) => (
          <span
            key={t.at}
            style={
              {
                "--at": `${t.at * 100}%`,
                "--pull": `${-t.at * 100}%`,
              } as CSSProperties
            }
          >
            {t.text}
          </span>
        ))}
      </div>
      {unit && <figcaption>{unit}</figcaption>}
    </figure>
  );
}
