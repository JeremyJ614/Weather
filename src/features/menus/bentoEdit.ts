"use client";

import { useCallback, useLayoutEffect, useRef, useState } from "react";

/** A tile's size in the launcher: one cell, two cells wide, or two by two. */
export type TileSize = "S" | "W" | "L";
export type BentoLayout = { order: string[]; sizes: Record<string, TileSize> };
const NEXT: Record<TileSize, TileSize> = { S: "W", W: "L", L: "S" };
const HOLD_MS = 450;
const SWAP_GAP_MS = 240;

const reduced = () =>
  typeof window !== "undefined" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Build Your Own Bento (Z2-4): hold any tile and the grid drops into edit mode (tiles wiggle out of step),
 * drag a tile over another and they trade places while every other tile glides to its new spot (FLIP),
 * tap a tile's corner to make it wide or large. `save` gets the finished layout when editing ends.
 */
export function useBentoEdit(
  layout: BentoLayout,
  save: (l: BentoLayout) => void,
) {
  const [draft, setDraft] = useState<BentoLayout | null>(null);
  const [dragKey, setDragKey] = useState<string | null>(null);
  const els = useRef(new Map<string, HTMLElement>());
  const before = useRef<Map<string, DOMRect> | null>(null);
  const drag = useRef<{
    key: string;
    sx: number;
    sy: number;
    ol: number;
    ot: number;
    x: number;
    y: number;
  } | null>(null);
  const hold = useRef<{ t: number; key: string; x: number; y: number } | null>(
    null,
  );
  const held = useRef<string | null>(null);
  const lastSwap = useRef(0);
  const editing = draft !== null;
  const cur = draft ?? layout;

  /** Remembers where every tile is, so the next render can glide them from there. */
  const snap = () => {
    const m = new Map<string, DOMRect>();
    els.current.forEach((el, k) => m.set(k, el.getBoundingClientRect()));
    before.current = m;
  };

  const follow = (el: HTMLElement) => {
    const d = drag.current;
    if (!d) return;
    el.style.transform = `translate(${d.x - d.sx - (el.offsetLeft - d.ol)}px, ${d.y - d.sy - (el.offsetTop - d.ot)}px) scale(1.06)`;
  };

  useLayoutEffect(() => {
    const was = before.current;
    before.current = null;
    if (was) {
      const ms = reduced() ? 0 : 380;
      els.current.forEach((el, k) => {
        if (drag.current?.key === k) return;
        const a = was.get(k);
        if (!a) return;
        const b = el.getBoundingClientRect();
        if (
          Math.abs(a.left - b.left) +
            Math.abs(a.top - b.top) +
            Math.abs(a.width - b.width) +
            Math.abs(a.height - b.height) <
          1
        )
          return;
        el.animate(
          [
            {
              transformOrigin: "0 0",
              transform: `translate(${a.left - b.left}px, ${a.top - b.top}px) scale(${a.width / b.width}, ${a.height / b.height})`,
            },
            { transformOrigin: "0 0", transform: "none" },
          ],
          { duration: ms, easing: "cubic-bezier(.2,.9,.2,1)" },
        );
      });
    }
    const d = drag.current;
    if (d) {
      const el = els.current.get(d.key);
      if (el) follow(el);
    }
  });

  const start = useCallback(() => {
    if (typeof navigator !== "undefined" && "vibrate" in navigator) {
      try {
        navigator.vibrate(12);
      } catch {}
    }
    setDraft(
      (d) => d ?? { order: [...layout.order], sizes: { ...layout.sizes } },
    );
  }, [layout]);

  const done = useCallback(() => {
    if (draft) save(draft);
    setDraft(null);
    setDragKey(null);
    drag.current = null;
  }, [draft, save]);

  const cycle = (key: string) => {
    snap();
    setDraft((d) => {
      const base = d ?? {
        order: [...layout.order],
        sizes: { ...layout.sizes },
      };
      return {
        ...base,
        sizes: { ...base.sizes, [key]: NEXT[base.sizes[key] ?? "S"] },
      };
    });
  };

  const reset = (def: BentoLayout) => {
    snap();
    setDraft({ order: [...def.order], sizes: { ...def.sizes } });
  };

  const end = (key: string, el: HTMLElement) => {
    if (hold.current) {
      clearTimeout(hold.current.t);
      hold.current = null;
    }
    if (drag.current?.key !== key) return;
    drag.current = null;
    setDragKey(null);
    el.style.transition = reduced()
      ? ""
      : "transform .3s cubic-bezier(.2,.9,.2,1)";
    el.style.transform = "";
    window.setTimeout(() => (el.style.transition = ""), 320);
  };

  /** Everything a tile needs: its ref and its pointer handling. */
  const tile = (key: string) => ({
    ref: (el: HTMLElement | null) => {
      if (el) els.current.set(key, el);
      else els.current.delete(key);
    },
    "data-drag": dragKey === key || undefined,
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      if ((e.target as HTMLElement).closest("[data-bento-size]")) return;
      if (!editing) {
        const t = window.setTimeout(() => {
          held.current = key;
          hold.current = null;
          start();
        }, HOLD_MS);
        hold.current = { t, key, x: e.clientX, y: e.clientY };
        return;
      }
      const el = e.currentTarget;
      el.setPointerCapture(e.pointerId);
      drag.current = {
        key,
        sx: e.clientX,
        sy: e.clientY,
        ol: el.offsetLeft,
        ot: el.offsetTop,
        x: e.clientX,
        y: e.clientY,
      };
      setDragKey(key);
    },
    onPointerMove: (e: React.PointerEvent<HTMLElement>) => {
      const h = hold.current;
      if (h && Math.abs(e.clientX - h.x) + Math.abs(e.clientY - h.y) > 8) {
        clearTimeout(h.t);
        hold.current = null;
      }
      const d = drag.current;
      if (!d || d.key !== key) return;
      d.x = e.clientX;
      d.y = e.clientY;
      follow(e.currentTarget);
      if (performance.now() - lastSwap.current < SWAP_GAP_MS) return;
      let over: string | null = null;
      els.current.forEach((el, k) => {
        if (k === key || over) return;
        const q = el.getBoundingClientRect();
        if (
          e.clientX > q.left &&
          e.clientX < q.right &&
          e.clientY > q.top &&
          e.clientY < q.bottom
        )
          over = k;
      });
      if (!over) return;
      lastSwap.current = performance.now();
      const target: string = over;
      snap();
      setDraft((dr) => {
        if (!dr) return dr;
        const o = dr.order.filter((k) => k !== key);
        const at =
          o.indexOf(target) +
          (dr.order.indexOf(key) < dr.order.indexOf(target) ? 1 : 0);
        o.splice(at, 0, key);
        return { ...dr, order: o };
      });
    },
    onPointerUp: (e: React.PointerEvent<HTMLElement>) =>
      end(key, e.currentTarget),
    onPointerCancel: (e: React.PointerEvent<HTMLElement>) =>
      end(key, e.currentTarget),
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
    onClickCapture: (e: React.MouseEvent) => {
      if ((e.target as HTMLElement).closest("[data-bento-size]")) return;
      if (editing || held.current === key) {
        e.preventDefault();
        e.stopPropagation();
      }
      held.current = null;
    },
  });

  return { editing, layout: cur, start, done, cycle, reset, tile };
}

/** A saved layout cleaned against the pages that exist now: unknown ones dropped, new ones added at the end. */
export function cleanLayout(
  saved: unknown,
  keys: string[],
  def: Record<string, TileSize>,
): BentoLayout {
  const s = (saved ?? {}) as Partial<BentoLayout>;
  const order = Array.isArray(s.order)
    ? s.order.filter(
        (k, i, a): k is string =>
          typeof k === "string" && keys.includes(k) && a.indexOf(k) === i,
      )
    : [];
  const sizes: Record<string, TileSize> = {};
  for (const k of keys) {
    const v = s.sizes?.[k];
    sizes[k] = v === "S" || v === "W" || v === "L" ? v : (def[k] ?? "S");
  }
  return {
    order: [...order, ...keys.filter((k) => !order.includes(k))],
    sizes,
  };
}
