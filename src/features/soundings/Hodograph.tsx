"use client";

import { useEffect, useRef, useState } from "react";
import { RotateCcw } from "lucide-react";
import type { Analysis } from "@/lib/soundings/thermo";
import { useLive } from "@/features/maps/warnfxStore";
import { hodoGeom } from "./geom";

const S = 300;

/**
 * Hodograph (knots) colored by height, with Bunkers movers and 0–1 km SRH shaded. It draws itself
 * from the ground up when it scrolls into view, a dot riding the wind, and can be replayed.
 */
export function Hodograph({ a, c }: { a: Analysis; c: (k: string) => string }) {
  const h = hodoGeom(a, S);
  const wrap = useRef<HTMLDivElement>(null);
  const paths = useRef<(SVGPathElement | null)[]>([]);
  const dot = useRef<SVGCircleElement>(null);
  const [run, setRun] = useState(0);
  const [drawn, setDrawn] = useState(false);
  const n = h.enough ? h.bands.length : 0;
  const live = useLive("hodoDraw");

  useEffect(() => {
    const box = wrap.current;
    if (!box || !n || !live) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    const go = () => {
      const ps = paths.current
        .slice(0, n)
        .filter((p): p is SVGPathElement => !!p);
      const lens = ps.map((p) => p.getTotalLength());
      const total = lens.reduce((x, y) => x + y, 0) || 1;
      const DUR = 3200;
      const t0 = performance.now();
      ps.forEach((p) => p.style.setProperty("stroke-dasharray", "0 1"));
      const frame = (now: number) => {
        const t = Math.min(1, (now - t0) / DUR);
        const e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
        let dist = e * total;
        let tip: DOMPoint | null = null;
        ps.forEach((p, i) => {
          const k = Math.max(0, Math.min(1, dist / lens[i]));
          p.style.setProperty("stroke-dasharray", `${k} 1`);
          if (k > 0) tip = p.getPointAtLength(lens[i] * k);
          dist -= lens[i];
        });
        if (dot.current && tip) {
          const pt = tip as DOMPoint;
          dot.current.setAttribute("cx", String(pt.x));
          dot.current.setAttribute("cy", String(pt.y));
          dot.current.style.opacity = t < 1 ? "1" : "0";
        }
        if (t < 1) raf = requestAnimationFrame(frame);
        else {
          ps.forEach((p) => p.style.removeProperty("stroke-dasharray"));
          setDrawn(true);
        }
      };
      raf = requestAnimationFrame(frame);
    };
    // Draw the first time it is on screen; "Replay" draws it again.
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting && (run > 0 || !drawn)) {
        io.disconnect();
        go();
      }
    });
    io.observe(box);
    return () => {
      io.disconnect();
      cancelAnimationFrame(raf);
    };
    // Draws once on first view, then on every replay.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run, n, live]);

  if (!h.enough)
    return (
      <p className="text-sm text-muted">
        Not enough wind data for a hodograph.
      </p>
    );
  const { C, k } = h;
  return (
    <div ref={wrap} className="relative mx-auto w-full max-w-md">
      <svg
        viewBox={`0 0 ${S} ${S}`}
        className="w-full"
        role="img"
        aria-label="Hodograph"
      >
        {h.rings.map((r) => (
          <g key={r}>
            <circle
              cx={C}
              cy={C}
              r={r * k}
              fill="none"
              stroke="var(--line)"
              strokeWidth={0.8}
            />
            <text
              x={C - r * k * 0.707 - 2}
              y={C + r * k * 0.707 + 9}
              textAnchor="end"
              fontSize={8}
              fill="var(--muted)"
            >
              {r}
            </text>
          </g>
        ))}
        <line x1={C} x2={C} y1={6} y2={S - 6} stroke="var(--line)" />
        <line y1={C} y2={C} x1={6} x2={S - 6} stroke="var(--line)" />
        {h.srh && (
          <path d={h.srh} fill={c("0-1")} fillOpacity={0.18} stroke="none" />
        )}
        {h.bands.map((b, i) => (
          <path
            key={b.key}
            ref={(el) => {
              paths.current[i] = el;
            }}
            pathLength={1}
            d={b.d}
            fill="none"
            stroke={c(b.key)}
            strokeWidth={2.6}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        ))}
        {h.ticks.map((p) => (
          <g key={p.label}>
            <circle
              cx={p.x}
              cy={p.y}
              r={3}
              fill="#0b0c14"
              stroke="#fff"
              strokeWidth={1}
            />
            <text
              x={p.x + 5}
              y={p.y - 4}
              fontSize={9}
              fontWeight={700}
              fill="#fff"
            >
              {p.label}
            </text>
          </g>
        ))}
        {h.rm && (
          <>
            <circle
              cx={h.rm.x}
              cy={h.rm.y}
              r={4.5}
              fill="none"
              stroke={c("storm")}
              strokeWidth={1.6}
            />
            <text
              x={h.rm.x + 7}
              y={h.rm.y + 3}
              fontSize={9}
              fontWeight={700}
              fill={c("storm")}
            >
              RM
            </text>
          </>
        )}
        {h.lm && (
          <>
            <circle
              cx={h.lm.x}
              cy={h.lm.y}
              r={4}
              fill="none"
              stroke={c("storm")}
              strokeOpacity={0.6}
              strokeWidth={1.2}
            />
            <text
              x={h.lm.x + 7}
              y={h.lm.y + 3}
              fontSize={9}
              fill={c("storm")}
              fillOpacity={0.7}
            >
              LM
            </text>
          </>
        )}
        <circle
          ref={dot}
          r={4.5}
          fill="#fff"
          style={{ opacity: 0, filter: "drop-shadow(0 0 5px #fff)" }}
        />
        {h.mean && (
          <rect
            x={h.mean.x - 3}
            y={h.mean.y - 3}
            width={6}
            height={6}
            fill="none"
            stroke={c("storm")}
            strokeOpacity={0.7}
          />
        )}
      </svg>
      {live && (
        <button
          type="button"
          onClick={() => setRun((r) => r + 1)}
          className="absolute right-0 top-0 inline-flex min-h-11 items-center gap-1.5 rounded-full border border-line bg-surface px-3 text-xs font-bold text-muted"
          aria-label="Draw the hodograph again"
        >
          <RotateCcw className="size-3.5" aria-hidden /> Replay
        </button>
      )}
    </div>
  );
}
