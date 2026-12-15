"use client";

import { useEffect, useState } from "react";
import s from "./ThunderLoader.module.css";

/**
 * Waiting as a tiny lesson: a bolt draws itself, the panel flashes, then a timer counts the
 * seconds to thunder. Five seconds is about a mile. The flash is skipped for reduced motion.
 */
export function ThunderLoader() {
  const [t, setT] = useState(0);
  useEffect(() => {
    const t0 = performance.now();
    const id = setInterval(() => setT((performance.now() - t0) / 1000), 100);
    return () => clearInterval(id);
  }, []);
  const miles = t / 5;
  return (
    <div
      className={s.wrap}
      role="status"
      aria-live="polite"
      aria-label="Loading"
    >
      <div className={s.panel}>
        <span className={s.flash} aria-hidden />
        <svg viewBox="0 0 64 88" className={s.bolt} aria-hidden>
          <path
            d="M38 2 L10 50 H30 L24 86 L54 34 H33 Z"
            pathLength={1}
            className={s.glow}
          />
          <path
            d="M38 2 L10 50 H30 L24 86 L54 34 H33 Z"
            pathLength={1}
            className={s.line}
          />
        </svg>
      </div>
      <p className={s.count}>
        <b>{t.toFixed(1)}</b> s
      </p>
      <p className={s.say}>
        {t < 1.2
          ? "Flash. Now count to the thunder."
          : `About ${miles < 0.1 ? "0.1" : miles.toFixed(1)} ${miles.toFixed(1) === "1.0" ? "mile" : "miles"} away. Every five seconds is one mile.`}
      </p>
    </div>
  );
}
