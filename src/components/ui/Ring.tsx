"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import { X } from "lucide-react";
import s from "./Ring.module.css";

export type RingKid = {
  id: string;
  label: string;
  on?: boolean;
  act: () => void;
};
export type RingItem = {
  id: string;
  label: string;
  icon: ReactNode;
  /** It is switched on. */
  on?: boolean;
  /** Its state, said in the middle while the finger is on it. */
  note?: string;
  act?: () => void;
  /** A switch: the ring stays open after it. */
  stay?: boolean;
  /** Choices on an outer arc. */
  kids?: RingKid[];
};

/** The dial's edges: the middle, the ring of tools, the arc of choices outside it. */

const IN = 55;
const OUT = 122;
const ARC = [131, 171];
const SIZE = 352;
const RAD = Math.PI / 180;

/** A slice of a ring with rounded corners; `gap` pixels are left free on each side. */
function slice(
  r0: number,
  r1: number,
  a0: number,
  a1: number,
  gap: number,
  c: number,
) {
  const p = (r: number, a: number) =>
    `${(r * Math.cos(a)).toFixed(2)} ${(r * Math.sin(a)).toFixed(2)}`;
  const [i0, i1] = [a0 + gap / r0, a1 - gap / r0];
  const [o0, o1] = [a0 + gap / r1, a1 - gap / r1];
  return [
    `M${p(r1, o0 + c / r1)}`,
    `A${r1} ${r1} 0 0 1 ${p(r1, o1 - c / r1)}`,
    `Q${p(r1, o1)} ${p(r1 - c, o1)}`,
    `L${p(r0 + c, i1)}`,
    `Q${p(r0, i1)} ${p(r0, i1 - c / r0)}`,
    `A${r0} ${r0} 0 0 0 ${p(r0, i0 + c / r0)}`,
    `Q${p(r0, i0)} ${p(r0 + c, i0)}`,
    `L${p(r1 - c, o0)}`,
    `Q${p(r1, o0)} ${p(r1, o0 + c / r1)}Z`,
  ].join("");
}

/**
 * One button that opens into a dial of tools around the thumb (owner's pick zzg:4, upgrade 7.4).
 * Tap it and tap a tool, or press, slide and let go in one move. Every slice's place is worked out
 * once and only ever leans out along its own direction, so nothing in the dial can wander.
 */
export function Ring({
  items,
  label,
  className = "",
}: {
  items: RingItem[];
  label: string;
  className?: string;
}) {
  const [open, setOpen] = useState<{
    x: number;
    y: number;
    k: number;
    from: [number, number];
  } | null>(null);
  const [hot, setHot] = useState<{ i: number; kid: number } | null>(null);
  /** Whose outer arc is out. */
  const [out, setOut] = useState(-1);
  const start = useRef<HTMLButtonElement>(null);
  const dial = useRef<HTMLDivElement>(null);
  const press = useRef({ on: false, at: 0, moved: false, x: 0, y: 0 });
  const n = items.length;
  const wide = 360 / n;
  const mid = (i: number) => -90 + i * wide;
  /** An arc of choices, centered on its tool. */
  const kidsOf = (i: number) => {
    const kids = items[i]?.kids ?? [];
    const w = Math.min(46, 200 / Math.max(1, kids.length));
    return kids.map((k, j) => ({
      ...k,
      w,
      a: mid(i) + (j - (kids.length - 1) / 2) * w,
    }));
  };

  const bloom = useCallback(() => {
    const b = start.current;
    const box = b?.offsetParent as HTMLElement | null;
    if (!b || !box) return;
    const [W, H] = [box.clientWidth, box.clientHeight];
    const k = Math.min(1, (W - 6) / SIZE, (H - 6) / SIZE);
    const half = (SIZE / 2) * k + 2;
    const [bx, by] = [
      b.offsetLeft + b.offsetWidth / 2,
      b.offsetTop + b.offsetHeight / 2,
    ];
    const x = Math.max(half, Math.min(W - half, bx));
    const y = Math.max(half, Math.min(H - half, by));
    setOpen({ x, y, k, from: [(bx - x) / k, (by - y) / k] });
    setHot(null);
    setOut(-1);
  }, []);
  const close = useCallback(() => {
    setOpen(null);
    setHot(null);
    setOut(-1);
  }, []);

  /** What a point of the dial is over. */
  const under = (clientX: number, clientY: number) => {
    const b = dial.current?.getBoundingClientRect();
    if (!b || !open) return null;
    const x = (clientX - b.left - b.width / 2) / open.k;
    const y = (clientY - b.top - b.height / 2) / open.k;
    const r = Math.hypot(x, y);
    const a = Math.atan2(y, x) / RAD;
    if (r < IN - 4) return null;
    const near = (to: number) => Math.abs(((a - to + 540) % 360) - 180);
    if (out >= 0 && r > OUT + 4) {
      const kids = kidsOf(out);
      const j = kids.findIndex((k) => near(k.a) <= k.w / 2);
      return j < 0 ? null : { i: out, kid: j };
    }
    const i = Math.round((a + 90 + 360) / wide) % n;
    // Sliding out through a tool with choices opens them.
    if (r > OUT + 4)
      return items[i].kids?.length ? { i, kid: -1, reach: true } : null;
    return { i, kid: -1 };
  };
  const point = (e: { clientX: number; clientY: number }) => {
    const h = under(e.clientX, e.clientY);
    if (h && "reach" in h) setOut(h.i);
    if (h?.i !== hot?.i || h?.kid !== hot?.kid) {
      if (h) navigator.vibrate?.(6);
      setHot(h && { i: h.i, kid: h.kid });
    }
    return h;
  };
  const choose = (h: { i: number; kid: number } | null) => {
    if (!h) return;
    const it = items[h.i];
    if (h.kid >= 0) {
      it.kids![h.kid].act();
      return close();
    }
    if (it.kids?.length) return setOut(out === h.i ? -1 : h.i);
    navigator.vibrate?.(12);
    it.act?.();
    if (!it.stay) close();
  };

  // A press that began on the button goes on over the dial.
  const down = (e: PointerEvent<HTMLButtonElement>) => {
    if (e.button > 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    press.current = {
      on: true,
      at: e.timeStamp,
      moved: false,
      x: e.clientX,
      y: e.clientY,
    };
    navigator.vibrate?.(8);
    if (open) close();
    else bloom();
  };
  const drag = (e: PointerEvent) => {
    const p = press.current;
    if (!p.on) return;
    if (Math.hypot(e.clientX - p.x, e.clientY - p.y) > 12) p.moved = true;
    if (p.moved && open) point(e);
  };
  const lift = (e: PointerEvent) => {
    const p = press.current;
    if (!p.on) return;
    p.on = false;
    // A tap leaves it open; a slide picks what it ended on.
    if (p.moved && open) choose(under(e.clientX, e.clientY));
  };

  useEffect(() => {
    if (!open) return;
    const esc = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "Escape") return;
      close();
      start.current?.focus();
    };
    addEventListener("keydown", esc);
    return () => removeEventListener("keydown", esc);
  }, [open, close]);
  const keys = (e: KeyboardEvent) => {
    const all = [
      ...(dial.current?.querySelectorAll<SVGGElement>('[role^="menuitem"]') ??
        []),
    ];
    const at = all.indexOf(document.activeElement as unknown as SVGGElement);
    const by = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[
      e.key
    ];
    if (by) {
      e.preventDefault();
      all[(at + by + all.length) % all.length]?.focus();
    } else if ((e.key === "Enter" || e.key === " ") && at >= 0) {
      e.preventDefault();
      const [i, kid] = all[at].dataset.at!.split(",").map(Number);
      choose({ i, kid });
    }
  };

  const it = hot ? items[hot.i] : null;
  const kid = hot && hot.kid >= 0 ? it?.kids?.[hot.kid] : null;
  return (
    <>
      <button
        ref={start}
        type="button"
        className={`${s.start} ${className}`}
        data-open={open ? "" : undefined}
        aria-haspopup="menu"
        aria-expanded={!!open}
        aria-label={label}
        onPointerDown={down}
        onPointerMove={drag}
        onPointerUp={lift}
        onPointerCancel={() => (press.current.on = false)}
        onKeyDown={(e) => {
          if (e.key !== "Enter" && e.key !== " ") return;
          e.preventDefault();
          if (open) return close();
          bloom();
          setTimeout(
            () =>
              dial.current
                ?.querySelector<SVGGElement>('[role^="menuitem"]')
                ?.focus(),
            60,
          );
        }}
      >
        <svg viewBox="-12 -12 24 24" aria-hidden>
          {Array.from({ length: 6 }, (_, i) => (
            <path
              key={i}
              d={slice(
                5.2,
                10.5,
                (i * 60 - 118) * RAD,
                (i * 60 - 62) * RAD,
                0.5,
                0.9,
              )}
            />
          ))}
          <circle r="2.3" />
        </svg>
      </button>
      {open && (
        <div
          className={s.veil}
          onPointerDown={(e) => e.target === e.currentTarget && close()}
        >
          <div
            ref={dial}
            className={s.place}
            style={{
              left: open.x,
              top: open.y,
              transform: `scale(${open.k})`,
            }}
          >
            <div
              className={s.dial}
              role="menu"
              aria-label={label}
              style={
                {
                  "--fx": `${open.from[0]}px`,
                  "--fy": `${open.from[1]}px`,
                } as CSSProperties
              }
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                if (!point(e)) setHot(null);
              }}
              onPointerMove={(e) => e.buttons > 0 && point(e)}
              onPointerUp={(e) => {
                const h = under(e.clientX, e.clientY);
                if (h) return choose(h);
                const b = dial.current!.getBoundingClientRect();
                const r = Math.hypot(
                  e.clientX - b.left - b.width / 2,
                  e.clientY - b.top - b.height / 2,
                );
                if (r < IN * open.k || r > (ARC[1] + 4) * open.k) close();
              }}
              onPointerCancel={() => setHot(null)}
              onKeyDown={keys}
            >
              <i className={s.sweep} aria-hidden />
              <svg
                viewBox={`${-SIZE / 2} ${-SIZE / 2} ${SIZE} ${SIZE}`}
                className={s.art}
              >
                <defs>
                  <radialGradient
                    id="ring-glass"
                    gradientUnits="userSpaceOnUse"
                    cx="0"
                    cy="0"
                    r={OUT}
                  >
                    <stop offset=".44" stopColor="#141829" />
                    <stop offset=".78" stopColor="#262c47" />
                    <stop offset="1" stopColor="#424b75" />
                  </radialGradient>
                  <linearGradient id="ring-sheen" x1="0" x2="0" y1="0" y2="1">
                    <stop offset="0" stopColor="#fff" stopOpacity=".3" />
                    <stop offset=".42" stopColor="#fff" stopOpacity=".04" />
                    <stop offset="1" stopColor="#fff" stopOpacity="0" />
                  </linearGradient>
                  <radialGradient
                    id="ring-lit"
                    gradientUnits="userSpaceOnUse"
                    cx="0"
                    cy="0"
                    r={ARC[1]}
                  >
                    <stop
                      offset=".3"
                      stopColor="var(--accent)"
                      stopOpacity="0"
                    />
                    <stop
                      offset=".71"
                      stopColor="var(--accent)"
                      stopOpacity=".44"
                    />
                    <stop
                      offset="1"
                      stopColor="var(--accent)"
                      stopOpacity=".3"
                    />
                  </radialGradient>
                </defs>
                <circle className={s.rim} r={OUT + 2.5} aria-hidden />
                <g className={s.ticks} aria-hidden>
                  {Array.from({ length: 72 }, (_, i) => (
                    <line
                      key={i}
                      x1={OUT + 4}
                      x2={OUT + (i % 6 ? 6.5 : 9)}
                      transform={`rotate(${i * 5})`}
                    />
                  ))}
                </g>
                {items.map((x, i) => {
                  const a = mid(i) * RAD;
                  const half = (wide / 2) * RAD;
                  const r = (IN + OUT) / 2 + 3;
                  const is = hot?.i === i && hot.kid < 0;
                  return (
                    <g
                      key={x.id}
                      className={s.slot}
                      style={
                        { "--late": `${(i / n) * 300}ms` } as CSSProperties
                      }
                    >
                      <g
                        className={s.tool}
                        role={x.stay ? "menuitemcheckbox" : "menuitem"}
                        aria-checked={x.stay ? !!x.on : undefined}
                        aria-expanded={x.kids?.length ? out === i : undefined}
                        aria-label={[x.label, x.note]
                          .filter(Boolean)
                          .join(", ")}
                        tabIndex={i ? -1 : 0}
                        data-at={`${i},-1`}
                        data-hot={is || undefined}
                        data-on={x.on || out === i || undefined}
                        data-dim={(out >= 0 && out !== i) || undefined}
                        style={
                          {
                            "--dx": `${(Math.cos(a) * 6).toFixed(2)}px`,
                            "--dy": `${(Math.sin(a) * 6).toFixed(2)}px`,
                          } as CSSProperties
                        }
                      >
                        <path
                          className={s.glass}
                          d={slice(IN, OUT, a - half, a + half, 2, 9)}
                        />
                        <path
                          className={s.sheen}
                          d={slice(IN + 2, OUT - 2, a - half, a + half, 3.5, 8)}
                        />
                        <path
                          className={s.lit}
                          d={slice(IN, OUT, a - half, a + half, 2, 9)}
                        />
                        <g
                          transform={`translate(${(Math.cos(a) * r).toFixed(1)} ${(Math.sin(a) * r).toFixed(1)})`}
                        >
                          <g
                            transform="translate(-10.5 -17)"
                            className={s.icon}
                          >
                            {x.icon}
                          </g>
                          <text y="16">{x.label}</text>
                        </g>
                        {!!x.kids?.length && (
                          <circle
                            className={s.more}
                            cx={(Math.cos(a) * (OUT - 6)).toFixed(1)}
                            cy={(Math.sin(a) * (OUT - 6)).toFixed(1)}
                            r="2"
                          />
                        )}
                      </g>
                    </g>
                  );
                })}
                {out >= 0 &&
                  kidsOf(out).map((k, j) => {
                    const a = k.a * RAD;
                    const half = (k.w / 2) * RAD;
                    const r = (ARC[0] + ARC[1]) / 2;
                    return (
                      <g
                        key={`${out}-${k.id}`}
                        className={s.kid}
                        role="menuitemradio"
                        aria-checked={!!k.on}
                        aria-label={k.label}
                        tabIndex={-1}
                        data-at={`${out},${j}`}
                        data-hot={
                          (hot?.i === out && hot.kid === j) || undefined
                        }
                        data-on={k.on || undefined}
                        style={
                          {
                            "--late": `${Math.abs(j - (items[out].kids!.length - 1) / 2) * 45}ms`,
                          } as CSSProperties
                        }
                      >
                        <path
                          className={s.glass}
                          d={slice(ARC[0], ARC[1], a - half, a + half, 2, 9)}
                        />
                        <path
                          className={s.sheen}
                          d={slice(
                            ARC[0] + 2,
                            ARC[1] - 2,
                            a - half,
                            a + half,
                            3.5,
                            8,
                          )}
                        />
                        <path
                          className={s.lit}
                          d={slice(ARC[0], ARC[1], a - half, a + half, 2, 9)}
                        />
                        {k.label.split("\n").map((w, q, all) => (
                          <text
                            key={w}
                            x={(Math.cos(a) * r).toFixed(1)}
                            y={(
                              Math.sin(a) * r +
                              4 +
                              (q - (all.length - 1) / 2) * 13
                            ).toFixed(1)}
                          >
                            {w}
                          </text>
                        ))}
                      </g>
                    );
                  })}
              </svg>
              <div className={s.hub} aria-hidden>
                {it ? (
                  <span key={`${hot!.i},${hot!.kid}`}>
                    <b>{kid ? kid.label.replace("\n", " ") : it.label}</b>
                    <small>{kid ? it.label : it.note}</small>
                  </span>
                ) : (
                  <X />
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
