"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Ellipsis } from "lucide-react";
import s from "./Admin.module.css";

export type Act = {
  id: string;
  label: string;
  icon: ReactNode;
  tone?: "bad";
  run: () => void;
};

/** Only one row stands open at a time. */
let shut: (() => void) | null = null;
const opened = (close: () => void) => {
  shut?.();
  shut = close;
};
const closed = () => {
  shut = null;
};

/**
 * A list row for a thumb (upgrade 11.1): slide it left for its actions, hold it to start picking
 * several. The three dots open the same actions, and a wide screen shows them all the time.
 */
export function Swipe({
  acts,
  onHold,
  picking,
  children,
}: {
  acts: Act[];
  onHold?: () => void;
  /** While several rows are being picked the row stays put. */
  picking?: boolean;
  children: ReactNode;
}) {
  const row = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const from = useRef<{ x: number; y: number; t: number } | null>(null);
  const by = useRef(0);
  const held = useRef(0);
  const eat = useRef(false);
  const wide = acts.length * 76;
  const slide = (x: number, live = false) => {
    const el = row.current;
    if (!el) return;
    el.style.setProperty("--x", `${x}px`);
    el.toggleAttribute("data-live", live);
  };
  const set = (v: boolean) => {
    if (v) opened(() => set(false));
    else if (open) closed();
    setOpen(v);
    slide(v ? -wide : 0);
  };
  useEffect(() => () => clearTimeout(held.current), []);
  const stays = open && !picking;
  return (
    <div
      ref={row}
      className={s.swipe}
      data-open={stays || undefined}
      data-picking={picking || undefined}
      style={{ ["--w" as string]: `${wide}px` }}
    >
      <div className={s.acts} inert={picking || undefined}>
        {acts.map((a) => (
          <button
            key={a.id}
            type="button"
            data-tone={a.tone}
            onClick={() => {
              set(false);
              a.run();
            }}
          >
            {a.icon}
            <span>{a.label}</span>
          </button>
        ))}
      </div>
      <div
        className={s.face}
        onPointerDown={(e) => {
          eat.current = false;
          if (picking || e.pointerType === "mouse" || !e.isPrimary) return;
          from.current = { x: e.clientX, y: e.clientY, t: e.timeStamp };
          by.current = 0;
          if (onHold)
            held.current = window.setTimeout(() => {
              from.current = null;
              eat.current = true;
              navigator.vibrate?.(12);
              onHold();
            }, 480);
        }}
        onPointerMove={(e) => {
          const f = from.current;
          if (!f) return;
          const dx = e.clientX - f.x;
          const dy = e.clientY - f.y;
          if (Math.hypot(dx, dy) > 9) clearTimeout(held.current);
          if (!by.current) {
            if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx))
              from.current = null;
            if (Math.abs(dx) < 11 || Math.abs(dx) < Math.abs(dy) * 1.3) return;
            try {
              e.currentTarget.setPointerCapture(e.pointerId);
            } catch {}
          }
          by.current = dx || 0.01;
          eat.current = true;
          const at = (open ? -wide : 0) + dx;
          // It gives a little past either end.
          slide(
            at > 0 ? at * 0.15 : at < -wide ? -wide + (at + wide) * 0.25 : at,
            true,
          );
        }}
        onPointerUp={(e) => {
          clearTimeout(held.current);
          const f = from.current;
          from.current = null;
          if (!f || !by.current) return;
          const v = by.current / Math.max(1, e.timeStamp - f.t);
          set(
            open ? !(by.current > 34 || v > 0.4) : by.current < -44 || v < -0.4,
          );
        }}
        onPointerCancel={() => {
          clearTimeout(held.current);
          from.current = null;
          set(open);
        }}
        onContextMenu={(e) => onHold && eat.current && e.preventDefault()}
        onClickCapture={(e) => {
          if (!eat.current && !stays) return;
          e.preventDefault();
          e.stopPropagation();
          if (!eat.current) set(false);
          eat.current = false;
        }}
      >
        {children}
      </div>
      {!picking && (
        <button
          type="button"
          className={s.dots}
          aria-label="Actions"
          aria-expanded={open}
          onClick={() => set(!open)}
        >
          <Ellipsis aria-hidden />
        </button>
      )}
    </div>
  );
}
