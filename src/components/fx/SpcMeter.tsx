"use client";

import { useEffect, useRef, useState } from "react";
import { catColors } from "@/lib/colors/spc";
import { useOwnColors } from "@/lib/colors/useOwnColors";
import { needleAngle, settled, spring, SPC_RISK } from "@/lib/fx/risk";
import { lift } from "@/lib/theme/contrast";
import s from "./SpcMeter.module.css";

const CX = 120;
const CY = 118;
const R1 = 104;
const R0 = 70;

const pt = (r: number, deg: number) => {
  const a = ((deg - 90) * Math.PI) / 180;
  return [CX + r * Math.cos(a), CY + r * Math.sin(a)].map((n) => n.toFixed(2));
};
/** An arc segment between two angles (-90 = far left, 90 = far right). */
const seg = (a0: number, a1: number) => {
  const [x0, y0] = pt(R1, a0);
  const [x1, y1] = pt(R1, a1);
  const [x2, y2] = pt(R0, a1);
  const [x3, y3] = pt(R0, a0);
  return `M${x0} ${y0}A${R1} ${R1} 0 0 1 ${x1} ${y1}L${x2} ${y2}A${R0} ${R0} 0 0 0 ${x3} ${y3}Z`;
};

/**
 * The SPC risk meter: six arc segments in the outlook's colors, and a needle that swings to the
 * day's category on a real spring (it overshoots and settles). Tap a segment or a chip to see
 * what each level means; the needle follows. `risk` is today's category for this place.
 */
export function SpcMeter({ risk }: { risk: string | null }) {
  const colors = catColors(useOwnColors());
  const today = risk ? SPC_RISK.findIndex((r) => r.id === risk) : -1;
  const [pick, setPick] = useState<number | null>(null);
  const shown = pick ?? (today >= 0 ? today : null);
  const needle = useRef<SVGGElement>(null);
  const state = useRef({ x: -90, v: 0, to: -90, raf: 0, last: 0 });

  useEffect(() => {
    const st = state.current;
    st.to = needleAngle(shown);
    const draw = () => {
      needle.current?.style.setProperty("transform", `rotate(${st.x}deg)`);
    };
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      st.x = st.to;
      st.v = 0;
      draw();
      return;
    }
    cancelAnimationFrame(st.raf);
    st.last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.032, (now - st.last) / 1000);
      st.last = now;
      [st.x, st.v] = spring(st.x, st.v, st.to, dt);
      draw();
      if (settled(st.x, st.v, st.to)) {
        st.x = st.to;
        draw();
        return;
      }
      st.raf = requestAnimationFrame(tick);
    };
    st.raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(st.raf);
  }, [shown]);

  const cur = shown === null ? null : SPC_RISK[shown];
  const step = 180 / SPC_RISK.length;
  return (
    <div className={s.meter}>
      <svg
        viewBox="0 0 240 134"
        role="img"
        aria-label={cur ? `SPC risk: ${cur.label}` : "No SPC risk today"}
      >
        {SPC_RISK.map((r, i) => {
          const a0 = -90 + i * step + 1.2;
          const a1 = -90 + (i + 1) * step - 1.2;
          return (
            <path
              key={r.id}
              d={seg(a0, a1)}
              fill={colors[i]}
              className={s.seg}
              data-on={shown === i}
              onClick={() => setPick(pick === i ? null : i)}
            />
          );
        })}
        <g
          ref={needle}
          className={s.needle}
          style={{ transformOrigin: `${CX}px ${CY}px` }}
        >
          <path
            d={`M${CX - 3.2} ${CY}L${CX} ${CY - 92}L${CX + 3.2} ${CY}Z`}
            className={s.blade}
          />
          <circle cx={CX} cy={CY} r="9" className={s.hub} />
        </g>
      </svg>
      <p
        className={s.name}
        style={{ color: shown === null ? "var(--muted)" : lift(colors[shown]) }}
      >
        {cur ? cur.label : "None"}
      </p>
      <p className={s.say} aria-live="polite">
        {pick !== null && pick !== today
          ? `${SPC_RISK[pick].say}`
          : cur
            ? cur.say
            : "No severe or thunderstorm risk from SPC today."}
      </p>
      <div className={s.chips} role="group" aria-label="Risk levels">
        {SPC_RISK.map((r, i) => (
          <button
            key={r.id}
            type="button"
            aria-pressed={shown === i}
            data-today={today === i}
            onClick={() => setPick(pick === i ? null : i)}
            style={{ ["--c" as string]: lift(colors[i]) }}
          >
            {r.id}
          </button>
        ))}
      </div>
      {pick !== null && pick !== today && (
        <button type="button" className={s.back} onClick={() => setPick(null)}>
          Back to today{today >= 0 ? `: ${SPC_RISK[today].label}` : ""}
        </button>
      )}
    </div>
  );
}
