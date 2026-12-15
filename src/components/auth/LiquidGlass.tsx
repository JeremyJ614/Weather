"use client";

import { useCallback, useRef } from "react";
import s from "./LiquidGlass.module.css";

/**
 * Liquid Glass Sign In (Z4-92): the sign in panel as a slab of liquid glass over a storm photo.
 * The photo shows through blurred and brightened; the rim is a refracted band of light whose
 * brightest point follows the pointer around the edge, and the slab leans a little toward it.
 */
export function LiquidGlass({
  photo,
  credit,
  children,
}: {
  photo: string;
  credit: string;
  children: React.ReactNode;
}) {
  const el = useRef<HTMLDivElement | null>(null);
  const raf = useRef(0);
  const move = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const n = el.current;
    if (
      !n ||
      e.pointerType === "touch" ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
      document.documentElement.dataset.tier === "low"
    )
      return;
    const r = n.getBoundingClientRect();
    const mx = (e.clientX - r.left) / r.width;
    const my = (e.clientY - r.top) / r.height;
    cancelAnimationFrame(raf.current);
    raf.current = requestAnimationFrame(() => {
      n.style.setProperty("--mx", mx.toFixed(3));
      n.style.setProperty("--my", my.toFixed(3));
      n.style.setProperty("--rx", `${((0.5 - my) * 5).toFixed(2)}deg`);
      n.style.setProperty("--ry", `${((mx - 0.5) * 5).toFixed(2)}deg`);
    });
  }, []);
  const leave = useCallback(() => {
    const n = el.current;
    if (!n) return;
    cancelAnimationFrame(raf.current);
    n.style.setProperty("--rx", "0deg");
    n.style.setProperty("--ry", "0deg");
  }, []);
  const ref = useCallback((n: HTMLDivElement | null) => {
    el.current = n;
  }, []);
  return (
    <div className={s.scene}>
      <span
        className={s.photo}
        style={{ backgroundImage: `url(${photo})` }}
        aria-hidden
      />
      <span className={s.shade} aria-hidden />
      <div
        ref={ref}
        className={s.tilt}
        onPointerMove={move}
        onPointerLeave={leave}
      >
        <div className={s.glass}>
          <span className={s.caustic} aria-hidden />
          <div className={s.body}>{children}</div>
          <span className={s.rim} aria-hidden />
        </div>
      </div>
      <small className={s.credit}>Photo: {credit}</small>
    </div>
  );
}

/** The springy switch between two ways in (PIN or an emailed link). */
export function SpringSwitch<M extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: M;
  options: { id: M; label: string }[];
  onChange: (m: M) => void;
  label: string;
}) {
  const at = Math.max(
    0,
    options.findIndex((o) => o.id === value),
  );
  return (
    <div
      className={s.switch}
      role="radiogroup"
      aria-label={label}
      style={{ "--n": options.length, "--at": at } as React.CSSProperties}
    >
      <span className={s.thumb} aria-hidden />
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={o.id === value}
          onClick={() => onChange(o.id)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
