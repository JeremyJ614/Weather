"use client";

import { useEffect, useRef } from "react";
import { SHAPES } from "@/lib/newsroom/show";
import { boardOf, type Opts } from "./boards";
import type { Engine } from "./engine";

/** A small monitor: a board at its finished moment, kept up to date by the control room. */
export function Still({
  engine,
  board,
  opt,
  wide,
  className,
}: {
  engine: Engine;
  board: string;
  opt: Opts;
  /** Dots across. */
  wide: number;
  className?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { w, h } = SHAPES[engine.shape];
  const o = JSON.stringify(opt);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    [c.width, c.height] = [wide, Math.round((wide * h) / w)];
    const secs = boardOf(board)?.secs ?? 8;
    return engine.still(c, {
      board,
      opt: JSON.parse(o) as Opts,
      t: Math.min(secs - 0.5, 5.5),
      secs,
    });
  }, [engine, board, o, wide, w, h]);
  return (
    <canvas
      ref={ref}
      className={className}
      style={{ aspectRatio: `${w} / ${h}` }}
      aria-hidden
    />
  );
}
