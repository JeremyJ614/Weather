"use client";

import { useEffect, useRef, type PointerEvent } from "react";
import s from "./badges.module.css";

/** Runs the storm on its own canvas and hands back what a finger does to it. */
export function useLive(
  order: string,
  setLive: (x: boolean) => void,
  /** Milliseconds the page gets to settle first; null waits. */
  after: number | null = 380,
) {
  const scene = useRef<HTMLDivElement>(null);
  const room = useRef<HTMLSpanElement>(null);
  const run = useRef<{ turn: (x: number) => void } | null>(null);
  const spin = useRef({ at: 0, v: 0, x: 0, t: 0, down: false, raf: 0 });

  useEffect(() => {
    if (after === null) return;
    let gone = false;
    let stop = () => {};
    const wrap = document.createElement("div");
    wrap.className = s.live;
    const cv = document.createElement("canvas");
    wrap.append(cv);
    // The page settles first; then the storm starts.
    const t = setTimeout(async () => {
      const { runGlobe } = await import("./globe/maker");
      if (gone || !scene.current) return;
      scene.current.append(wrap);
      const r = runGlobe(cv, JSON.parse(order), {
        running: () => !gone && setLive(true),
        failed: () => !gone && setLive(false),
        strike: () =>
          room.current?.animate(
            [
              { opacity: 0.5 },
              { opacity: 0.12, offset: 0.2 },
              { opacity: 0.4, offset: 0.26 },
              { opacity: 0 },
            ],
            { duration: 700, easing: "ease-out" },
          ),
      });
      if (!r) return wrap.remove();
      run.current = r;
      r.turn(spin.current.at);
      stop = r.stop;
    }, after);
    return () => {
      gone = true;
      clearTimeout(t);
      stop();
      run.current = null;
      wrap.remove();
      setLive(false);
    };
  }, [order, setLive, after]);

  useEffect(() => {
    const m = spin.current;
    return () => cancelAnimationFrame(m.raf);
  }, []);

  const glide = () => {
    const m = spin.current;
    m.v *= 0.95;
    m.at += m.v * 16;
    run.current?.turn(m.at);
    if (!m.down && Math.abs(m.v) > 0.00004)
      m.raf = requestAnimationFrame(glide);
  };
  const push = (by: number) => {
    const m = spin.current;
    m.v = by;
    cancelAnimationFrame(m.raf);
    m.raf = requestAnimationFrame(glide);
  };
  const hold = {
    onPointerDown: (e: PointerEvent<HTMLDivElement>) => {
      const m = spin.current;
      cancelAnimationFrame(m.raf);
      Object.assign(m, { down: true, x: e.clientX, t: e.timeStamp, v: 0 });
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    onPointerMove: (e: PointerEvent<HTMLDivElement>) => {
      const m = spin.current;
      if (!m.down) return;
      // A finger across the globe is a little over half a turn.
      const d = ((e.clientX - m.x) / e.currentTarget.clientWidth) * 3.4;
      const dt = Math.max(1, e.timeStamp - m.t);
      m.at += d;
      m.v = m.v * 0.6 + (d / dt) * 0.4;
      Object.assign(m, { x: e.clientX, t: e.timeStamp });
      run.current?.turn(m.at);
    },
    onPointerUp: () => {
      spin.current.down = false;
      spin.current.raf = requestAnimationFrame(glide);
    },
    onPointerCancel: () => {
      spin.current.down = false;
    },
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === "ArrowLeft") push(-0.002);
      else if (e.key === "ArrowRight") push(0.002);
      else return;
      e.preventDefault();
    },
  };
  return { hold, room, scene };
}
