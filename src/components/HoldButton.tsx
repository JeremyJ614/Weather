"use client";

import { useEffect, useRef, useState } from "react";
import "./HoldButton.css";

/**
 * Hold Button: press and hold to confirm. A fill tracks the hold, drains back if you let go early, and a
 * drawn check marks the finish. Keyboard: hold Enter or Space. Idea from Kokonut UI's Hold Button (MIT),
 * rebuilt here with this app's tokens and no dependencies. Styles: `.hb` in globals.css.
 */
export function HoldButton({
  onHold,
  children,
  holdLabel = "Keep holding",
  doneLabel = "Done",
  hintLabel = "Press and hold",
  ms = 900,
  className = "",
  disabled,
  title,
}: {
  onHold: () => void;
  children: React.ReactNode;
  holdLabel?: React.ReactNode;
  doneLabel?: React.ReactNode;
  hintLabel?: React.ReactNode;
  /** How long it must be held. */
  ms?: number;
  className?: string;
  disabled?: boolean;
  title?: string;
}) {
  const [state, setState] = useState<"idle" | "hold" | "done" | "hint">("idle");
  const fill = useRef<HTMLSpanElement>(null);
  const raf = useRef(0);
  const t0 = useRef(0);
  const live = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const call = useRef(onHold);
  useEffect(() => {
    call.current = onHold;
  });
  useEffect(
    () => () => {
      cancelAnimationFrame(raf.current);
      clearTimeout(timer.current);
    },
    [],
  );

  const set = (p: number, drain: boolean) => {
    const f = fill.current;
    if (!f) return;
    f.style.transition = drain
      ? "transform 0.35s cubic-bezier(.2,.8,.2,1)"
      : "none";
    f.style.transform = `scaleX(${p})`;
  };
  const start = () => {
    if (disabled || live.current || state === "done") return;
    live.current = true;
    clearTimeout(timer.current);
    t0.current = performance.now();
    setState("hold");
    const tick = (now: number) => {
      const p = Math.min(1, (now - t0.current) / ms);
      set(p, false);
      if (p < 1) {
        raf.current = requestAnimationFrame(tick);
        return;
      }
      live.current = false;
      setState("done");
      navigator.vibrate?.(20);
      call.current();
      timer.current = setTimeout(() => {
        set(0, false);
        setState("idle");
      }, 1600);
    };
    raf.current = requestAnimationFrame(tick);
  };
  const stop = () => {
    if (!live.current) return;
    live.current = false;
    cancelAnimationFrame(raf.current);
    const quick = performance.now() - t0.current < 250;
    set(0, true);
    setState(quick ? "hint" : "idle");
    if (quick) timer.current = setTimeout(() => setState("idle"), 1400);
  };

  return (
    <button
      type="button"
      className={`hb ${className}`}
      data-state={state}
      disabled={disabled}
      title={title}
      aria-label={
        typeof children === "string"
          ? `${children}. Press and hold to confirm.`
          : undefined
      }
      onPointerDown={(e) => {
        if (e.button !== 0 && e.pointerType === "mouse") return;
        start();
      }}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        if ((e.key === "Enter" || e.key === " ") && !e.repeat) {
          e.preventDefault();
          start();
        }
      }}
      onKeyUp={(e) => (e.key === "Enter" || e.key === " ") && stop()}
      onBlur={stop}
    >
      <span className="hb-fill" ref={fill} aria-hidden />
      <span className="hb-in" aria-live="polite">
        {state === "done" && (
          <svg className="hb-ck" viewBox="0 0 24 24" aria-hidden>
            <path d="M5 12.5l4.5 4.5L19 7.5" />
          </svg>
        )}
        {state === "done"
          ? doneLabel
          : state === "hold"
            ? holdLabel
            : state === "hint"
              ? hintLabel
              : children}
      </span>
    </button>
  );
}
