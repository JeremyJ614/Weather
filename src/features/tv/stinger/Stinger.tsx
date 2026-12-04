"use client";

import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import type { TransitionId } from "@/lib/tv/settings";
import { makeGl, type Gl } from "./gl";
import s from "./Stinger.module.css";

export type StingerApi = {
  /** Covers the screen, awaits `swap` while covered, then uncovers. */
  play: (
    kind: TransitionId,
    label: string,
    swap: () => Promise<void>,
  ) => Promise<void>;
};

/** [cover ms, minimum hold ms, uncover ms] */
const TIMING: Record<TransitionId, [number, number, number]> = {
  loader: [760, 650, 900],
  distortion: [950, 200, 950],
  liquid: [1000, 200, 1000],
  section: [1100, 700, 1100],
  iris: [760, 150, 860],
  blinds: [760, 150, 820],
  radar: [650, 650, 760],
  sweep: [700, 120, 720],
  fade: [460, 120, 600],
};
/** The loader's six colors (Admin → Weather Center TV → Colors). */
const LOADER = [1, 2, 3, 4, 5, 6].map((n) => `var(--tv-fx-${n})`);
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export const Stinger = forwardRef<StingerApi>(function Stinger(_, ref) {
  const [kind, setKind] = useState<TransitionId>("fade");
  const [phase, setPhase] = useState<"in" | "hold" | "out" | null>(null);
  const [label, setLabel] = useState("");
  const canvas = useRef<HTMLCanvasElement>(null);
  const gl = useRef<Gl | null | undefined>(undefined);
  const busy = useRef(false);

  // Build the WebGL transitions while the first screen plays, not during the first change
  // (shader setup used to stall it). Low-end devices skip them for the CSS ones.
  useEffect(() => {
    const low = document.documentElement.dataset.tier === "low";
    const idle =
      (window as { requestIdleCallback?: (f: () => void) => number })
        .requestIdleCallback ?? ((f: () => void) => setTimeout(f, 1500));
    if (!low)
      idle(() => {
        if (gl.current === undefined && canvas.current)
          gl.current = makeGl(canvas.current);
      });
    return () => gl.current?.dispose();
  }, []);

  useImperativeHandle(ref, () => ({
    async play(k, text, swap) {
      if (busy.current) return swap();
      busy.current = true;
      const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
      const low = document.documentElement.dataset.tier === "low";
      let use: TransitionId = calm ? "fade" : k;
      if (low && (use === "distortion" || use === "liquid")) use = "loader";
      const webgl = use === "distortion" || use === "liquid";
      if (webgl && gl.current === undefined && canvas.current)
        gl.current = makeGl(canvas.current);
      if (webgl && !gl.current) use = "loader";
      const [c, h, u] = TIMING[use];
      setKind(use);
      setLabel(text);
      try {
        if (use === "distortion" || use === "liquid") {
          const g = gl.current!;
          const n = use === "distortion" ? 0 : 1;
          setPhase("in");
          await g.play(n, c, 0, 1);
          setPhase("hold");
          await Promise.all([swap(), wait(h)]);
          setPhase("out");
          await g.play(n, u, 1, 2);
          g.clear();
        } else {
          // Let the panel paint in its start position before it moves.
          setPhase(null);
          await new Promise((r) =>
            requestAnimationFrame(() => requestAnimationFrame(r)),
          );
          setPhase("in");
          await wait(c);
          setPhase("hold");
          await Promise.all([swap(), wait(h)]);
          setPhase("out");
          await wait(u);
        }
      } finally {
        setPhase(null);
        busy.current = false;
      }
    },
  }));

  const words = label.split(" ");
  return (
    <div
      className={`${s.layer} ${s[kind]}`}
      data-phase={phase ?? undefined}
      aria-hidden
    >
      <canvas ref={canvas} className={s.canvas} />
      {kind === "loader" && (
        <>
          <div className={`${s.panel} ${s.top}`} />
          <div className={`${s.panel} ${s.bot}`} />
          <div className={s.bars}>
            <b>SSWX</b>
            {LOADER.map((c, i) => (
              <i
                key={c}
                style={{
                  ["--c" as string]: c,
                  animationDelay: `${-0.9 + i * 0.1}s`,
                }}
              />
            ))}
          </div>
        </>
      )}
      {kind === "section" && (
        <div className={s.outer}>
          <div className={s.inner}>
            <div className={s.cardTitle}>
              <small>UP NEXT</small>
              <h2>
                {words.map((w, j) => (
                  <span key={j} style={{ marginRight: "0.28em" }}>
                    {[...w].map((ch, i) => (
                      <span
                        key={i}
                        style={{
                          animationDelay: `${180 + ((i * 7 + j * 13) % 11) * 35}ms`,
                        }}
                      >
                        {ch}
                      </span>
                    ))}
                  </span>
                ))}
              </h2>
            </div>
          </div>
        </div>
      )}
      {kind === "iris" && (
        <>
          <div className={s.disc} />
          <div className={s.ring} />
        </>
      )}
      {kind === "blinds" &&
        Array.from({ length: 12 }, (_, i) => (
          <i key={i} style={{ ["--i" as string]: i }} />
        ))}
      {kind === "radar" && (
        <>
          <div className={s.scope} />
          <div className={s.beam} />
        </>
      )}
      {kind === "sweep" && <div className={s.bar} />}
      {kind === "fade" && <div className={s.shade} />}
    </div>
  );
});
