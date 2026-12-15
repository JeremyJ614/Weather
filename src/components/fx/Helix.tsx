"use client";

import { useEffect, useRef, useState } from "react";
import s from "./Helix.module.css";

export type HelixItem = { key: string; src: string; label: string };

// Design units; every length is multiplied by --k so the helix fits any width.
const STRIPS = 5;
const W = 210;
const R = 140;
const STEP = 42; // degrees between neighbouring panels
const DY = 66; // how far each panel climbs
const SW = W / STRIPS;
const ARC = ((SW / R) * 180) / Math.PI; // degrees one strip covers

const clamp = (v: number, lo: number, hi: number) =>
  Math.min(hi, Math.max(lo, v));

/**
 * A vertical helix of curved glass panels. Each panel is cut into thin strips laid on a cylinder, so the photo
 * really bends around it. Swipe sideways, scroll, use the arrow keys or the buttons to spin; tap a panel to bring
 * it to the front. Only transform and opacity change. `open` unfolds the stack into the helix and folds it back.
 */
export function Helix({
  items,
  start = 0,
  open,
  label,
  onSelect,
}: {
  items: HelixItem[];
  start?: number;
  open: boolean;
  label: string;
  onSelect?: (i: number) => void;
}) {
  const stage = useRef<HTMLDivElement>(null);
  const [at, setAt] = useState(clamp(start, 0, items.length - 1));
  const api = useRef<{
    open: (o: boolean) => void;
    go: (i: number) => void;
  } | null>(null);
  const openNow = useRef(open);
  const select = useRef(onSelect);
  useEffect(() => {
    select.current = onSelect;
  });

  useEffect(() => {
    const el = stage.current;
    const n = items.length;
    if (!el || !n) return;
    const strips = Array.from(el.querySelectorAll<HTMLElement>("[data-i]"));
    const reduce = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    let k = 1;
    let pos = clamp(start, 0, n - 1);
    let target = pos;
    let isOpen = openNow.current;
    let shown = Math.round(pos);
    let raf = 0;
    let idle = 0;
    let settle = 0;

    const paint = () => {
      const kk = k;
      for (const st of strips) {
        const i = Number(st.dataset.i);
        const j = Number(st.dataset.j);
        const d = i - pos;
        const a = isOpen
          ? d * STEP + (j - (STRIPS - 1) / 2) * ARC
          : (j - (STRIPS - 1) / 2) * ARC;
        const y = isOpen ? d * DY * kk : Math.abs(d) * 3 * kk;
        // Odd panels sit a hair further out, so neighbours that overlap never share a surface.
        const rr = R + (i % 2) * 9;
        const z = isOpen ? rr * kk : (R - Math.abs(d) * 4) * kk;
        const op = isOpen
          ? clamp(1 - Math.abs(d) * 0.27, 0, 1)
          : Math.abs(d) < 2.5
            ? clamp(1 - Math.abs(d) * 0.4, 0, 1)
            : 0;
        st.style.transform = `translate3d(0, ${y.toFixed(2)}px, 0) rotateY(${a.toFixed(2)}deg) translateZ(${z.toFixed(2)}px) scale(${isOpen ? 1 : 0.92})`;
        st.style.opacity = op.toFixed(3);
        st.style.zIndex = String(100 - Math.round(Math.abs(d) * 10));
        st.style.pointerEvents = op < 0.15 ? "none" : "";
      }
      const r = Math.round(pos);
      if (r !== shown) {
        shown = r;
        setAt(r);
        select.current?.(r);
      }
    };
    const measure = () => {
      k = clamp(el.clientWidth / 360, 0.62, 1.1);
      el.style.setProperty("--k", String(k));
      paint();
    };
    const frame = () => {
      raf = 0;
      const diff = target - pos;
      if (reduce || Math.abs(diff) < 0.002) pos = target;
      else pos += diff * 0.18;
      paint();
      if (pos !== target) raf = requestAnimationFrame(frame);
    };
    const run = () => {
      if (!raf) raf = requestAnimationFrame(frame);
    };
    const snap = () => {
      target = clamp(Math.round(target), 0, n - 1);
      run();
    };
    const setTarget = (v: number) => {
      target = clamp(v, 0, n - 1);
      run();
    };

    api.current = {
      go: (i) => {
        target = clamp(i, 0, n - 1);
        run();
      },
      open: (o) => {
        isOpen = o;
        if (!reduce) {
          el.dataset.settle = "";
          window.clearTimeout(settle);
          settle = window.setTimeout(() => delete el.dataset.settle, 1400);
        }
        paint();
      },
    };

    // Wheel spins the helix, but only while it has room to move, so the page can still scroll past it.
    const onWheel = (e: WheelEvent) => {
      if (!isOpen || Math.abs(e.deltaY) < Math.abs(e.deltaX)) return;
      if ((e.deltaY > 0 && target >= n - 1) || (e.deltaY < 0 && target <= 0))
        return;
      e.preventDefault();
      setTarget(target + e.deltaY / 220);
      window.clearTimeout(idle);
      idle = window.setTimeout(snap, 140);
    };
    let down: { x: number; from: number; moved: boolean; id: number } | null =
      null;
    const onDown = (e: PointerEvent) => {
      down = { x: e.clientX, from: target, moved: false, id: e.pointerId };
    };
    const onMove = (e: PointerEvent) => {
      if (!down || !isOpen) return;
      const dx = e.clientX - down.x;
      if (!down.moved && Math.abs(dx) > 6) {
        down.moved = true;
        el.setPointerCapture(down.id);
      }
      if (down.moved) setTarget(down.from - dx / (90 * k));
    };
    const onUp = (e: PointerEvent) => {
      const d = down;
      down = null;
      if (!d) return;
      if (d.moved) return snap();
      const hit = (e.target as HTMLElement).closest<HTMLElement>("[data-i]");
      if (hit && isOpen) setTarget(Number(hit.dataset.i));
    };
    const onKey = (e: KeyboardEvent) => {
      const by =
        e.key === "ArrowDown" || e.key === "ArrowRight"
          ? 1
          : e.key === "ArrowUp" || e.key === "ArrowLeft"
            ? -1
            : 0;
      if (by) {
        e.preventDefault();
        setTarget(Math.round(target) + by);
      } else if (e.key === "Home" || e.key === "End") {
        e.preventDefault();
        setTarget(e.key === "Home" ? 0 : n - 1);
      }
    };

    const ro = new ResizeObserver(measure);
    ro.observe(el);
    measure();
    el.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerup", onUp);
    el.addEventListener("pointercancel", () => (down = null));
    el.addEventListener("keydown", onKey);
    return () => {
      ro.disconnect();
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("keydown", onKey);
      window.cancelAnimationFrame(raf);
      window.clearTimeout(idle);
      window.clearTimeout(settle);
      api.current = null;
    };
  }, [items, start]);

  useEffect(() => {
    openNow.current = open;
    api.current?.open(open);
  }, [open]);

  return (
    <div className={s.wrap}>
      <div
        ref={stage}
        className={s.stage}
        role="group"
        aria-roledescription="carousel"
        aria-label={label}
        tabIndex={0}
      >
        <div className={s.group}>
          {items.map((it, i) =>
            Array.from({ length: STRIPS }, (_, j) => (
              <div
                key={`${it.key}-${j}`}
                className={s.strip}
                data-i={i}
                data-j={j}
                data-edge={j === 0 ? "l" : j === STRIPS - 1 ? "r" : undefined}
                aria-hidden="true"
              >
                <span
                  className={s.pic}
                  style={{
                    backgroundImage: `url(${it.src})`,
                    marginLeft: `calc(var(--k) * ${-SW * j}px)`,
                  }}
                />
              </div>
            )),
          )}
        </div>
      </div>
      <div className={s.bar}>
        <button
          type="button"
          className={s.btn}
          aria-label="Previous photo"
          disabled={at <= 0}
          onClick={() => api.current?.go(at - 1)}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M6 15l6-6 6 6" />
          </svg>
        </button>
        <span className={s.count} aria-live="polite">
          {items[at]?.label} · {at + 1} of {items.length}
        </span>
        <button
          type="button"
          className={s.btn}
          aria-label="Next photo"
          disabled={at >= items.length - 1}
          onClick={() => api.current?.go(at + 1)}
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M6 9l6 6 6-6" />
          </svg>
        </button>
      </div>
    </div>
  );
}
