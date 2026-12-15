"use client";

import { useLive } from "@/features/maps/warnfxStore";
import s from "./StarBorder.module.css";

/**
 * Star Border (Z4-3): two comets of light orbit a call to action's edge, one along the top and one
 * along the bottom, in opposite directions, like a satellite trail. Wraps the button as it is; the
 * owner can switch it off (admin, Live components and motion), and reduced motion holds it still.
 */
export function StarBorder({
  children,
  color,
  speed = 6,
  className = "",
  block = false,
}: {
  children: React.ReactNode;
  /** The comets' color; the site's accent by default. */
  color?: string;
  /** Seconds for one pass. */
  speed?: number;
  className?: string;
  /** Fill the row (for full width buttons). */
  block?: boolean;
}) {
  const live = useLive("starBorder");
  if (!live) return <>{children}</>;
  return (
    <span
      className={`${s.star} ${block ? s.block : ""} ${className}`}
      style={
        {
          "--sb-c": color ?? "var(--accent)",
          "--sb-s": `${speed}s`,
        } as React.CSSProperties
      }
    >
      <span className={s.bottom} aria-hidden />
      <span className={s.top} aria-hidden />
      <span className={s.inner}>{children}</span>
    </span>
  );
}
