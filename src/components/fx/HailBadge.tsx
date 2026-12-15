"use client";

import { useState } from "react";
import { HAIL, hailName, hailSay, stonePx } from "@/lib/fx/hail";
import s from "./HailBadge.module.css";

/** A glossy ice stone at its true relative size. */
function Stone({ inches, delay = 0 }: { inches: number; delay?: number }) {
  const px = stonePx(inches);
  return (
    <span className={s.stoneBox} aria-hidden>
      <i
        className={s.stone}
        style={{ width: px, height: px, animationDelay: `${delay}ms` }}
      />
    </span>
  );
}

/** A pill for one reported hail size: the stone, its name and the size. */
export function HailBadge({
  inches,
  compact = false,
}: {
  inches: number;
  compact?: boolean;
}) {
  return (
    <span
      className={`${s.badge} ${compact ? s.compact : ""}`}
      title={hailSay(hailName(inches), inches)}
    >
      <Stone inches={inches} />
      <span>
        {hailName(inches)}
        <small>{inches} in</small>
      </span>
    </span>
  );
}

/** The whole scale, pea to softball. Tap a stone to hear what it means. */
export function HailScale() {
  const [pick, setPick] = useState<number | null>(null);
  const cur = pick === null ? null : HAIL[pick];
  return (
    <section className={s.scale} aria-labelledby="hail-scale-h">
      <h3 id="hail-scale-h">How big is that hail?</h3>
      <div className={s.row}>
        {HAIL.map((h, i) => (
          <button
            key={h.name}
            type="button"
            className={s.badge}
            aria-pressed={pick === i}
            onClick={() => setPick(pick === i ? null : i)}
          >
            <Stone inches={h.inches} delay={i * 110} />
            <span>
              {h.name}
              <small>{h.inches} in</small>
            </span>
          </button>
        ))}
      </div>
      <p className={s.say} aria-live="polite">
        {cur
          ? hailSay(cur.name, cur.inches)
          : "Tap a badge. Each stone is drawn to its true relative size."}
      </p>
    </section>
  );
}
