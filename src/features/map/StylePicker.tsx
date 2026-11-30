"use client";

import { useEffect, useRef, useState } from "react";
import { Layers } from "lucide-react";
import { STYLE_IDS, STYLE_META, type StyleId } from "./styles/types";

type Props = {
  style: StyleId;
  onStyle: (s: StyleId) => void;
  terrain: boolean;
  onTerrain?: (on: boolean) => void;
  globe: boolean;
  onGlobe?: (on: boolean) => void;
  readable: boolean;
  onReadable?: (on: boolean) => void;
};

const row =
  "flex min-h-10 w-full items-center gap-2 rounded-lg px-2.5 text-left text-sm text-text hover:bg-surface2/60";

/** The basemap menu on every map: style, 3D terrain, globe view and GOES "Readable". */
export function StylePicker(p: Props) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent && e.key !== "Escape") return;
      if (e instanceof PointerEvent && box.current?.contains(e.target as Node))
        return;
      setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  const toggle = (label: string, on: boolean, set?: (v: boolean) => void) =>
    set && (
      <button
        type="button"
        role="switch"
        aria-checked={on}
        onClick={() => set(!on)}
        className={row}
      >
        <span
          aria-hidden
          className={`relative h-5 w-9 shrink-0 rounded-full border ${on ? "border-[var(--lit-line)]" : "border-line"}`}
        >
          <span
            className={`absolute top-0.5 left-0.5 size-3.5 rounded-full transition-transform ${on ? "translate-x-4 border border-accent shadow-[0_0_6px_var(--accent)]" : "bg-muted"}`}
          />
        </span>
        {label}
      </button>
    );

  return (
    <div ref={box} className="absolute right-2 bottom-9 z-10">
      <button
        type="button"
        aria-expanded={open}
        aria-label="Map style"
        onClick={() => setOpen(!open)}
        className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-line bg-bg/80 px-2.5 text-xs font-bold text-text backdrop-blur"
      >
        <Layers className="size-4 text-accent" aria-hidden />
        {STYLE_META[p.style].label}
      </button>
      {open && (
        <div
          role="menu"
          className="absolute right-0 bottom-11 grid max-h-[min(70vh,22rem)] w-60 max-w-[calc(100vw-2.5rem)] gap-0.5 overflow-y-auto rounded-2xl border border-line bg-bg/95 p-1.5 shadow-2xl backdrop-blur"
        >
          {STYLE_IDS.map((id) => (
            <button
              key={id}
              type="button"
              role="menuitemradio"
              aria-checked={p.style === id}
              onClick={() => {
                p.onStyle(id);
                setOpen(false);
              }}
              className={`${row} ${p.style === id ? "text-accent" : ""}`}
            >
              <span
                aria-hidden
                className={`size-2.5 shrink-0 rounded-full border ${p.style === id ? "border-accent shadow-[0_0_8px_var(--accent)]" : "border-line"}`}
              />
              <span className="grid">
                <b className="font-semibold">{STYLE_META[id].label}</b>
                <span className="text-xs text-muted">
                  {STYLE_META[id].desc}
                </span>
              </span>
            </button>
          ))}
          <hr className="my-1 border-line" />
          {toggle("3D terrain", p.terrain, p.onTerrain)}
          {toggle("Globe view", p.globe, p.onGlobe)}
          {p.style === "goes" &&
            toggle("Readable (dim clouds)", p.readable, p.onReadable)}
        </div>
      )}
    </div>
  );
}
