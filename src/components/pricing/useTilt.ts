"use client";

import { useCallback, useRef } from "react";

/**
 * Pointer tilt for pricing cards (Z4-29, Z4-30): sets --rx and --ry (degrees) and --mx and --my
 * (0 to 1, where the pointer is) on the element, once a frame, so CSS turns the card and moves its
 * glare with transforms only. Still on reduced motion and on low tier phones.
 */
export function useTilt<T extends HTMLElement>(max = 9) {
  const raf = useRef(0);
  const el = useRef<T | null>(null);
  const still = () =>
    typeof window === "undefined" ||
    window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
    document.documentElement.dataset.tier === "low";
  const set = (rx: number, ry: number, mx: number, my: number) => {
    const n = el.current;
    if (!n) return;
    n.style.setProperty("--rx", `${rx.toFixed(2)}deg`);
    n.style.setProperty("--ry", `${ry.toFixed(2)}deg`);
    n.style.setProperty("--mx", mx.toFixed(3));
    n.style.setProperty("--my", my.toFixed(3));
  };
  const onPointerMove = useCallback(
    (e: React.PointerEvent<T>) => {
      if (still() || e.pointerType === "touch") return;
      const r = e.currentTarget.getBoundingClientRect();
      const mx = (e.clientX - r.left) / r.width;
      const my = (e.clientY - r.top) / r.height;
      cancelAnimationFrame(raf.current);
      raf.current = requestAnimationFrame(() =>
        set((0.5 - my) * max * 2, (mx - 0.5) * max * 2, mx, my),
      );
    },
    [max],
  );
  const onPointerLeave = useCallback(() => {
    cancelAnimationFrame(raf.current);
    set(0, 0, 0.5, 0.3);
  }, []);
  const ref = useCallback((n: T | null) => {
    el.current = n;
  }, []);
  return { ref, onPointerMove, onPointerLeave };
}
