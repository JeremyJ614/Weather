"use client";

import Link from "@/components/IntentLink";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent,
} from "react";
import { ArrowLeft, ChevronRight, ChevronsUp } from "lucide-react";
import { NavIcon } from "@/components/NavIcon";
import { OPEN_MS, playDiamonds } from "./diamondFx";
import {
  D,
  namedAt,
  placeAt,
  placeOf,
  R,
  S,
  SHOWN,
  shownAt,
  turnTo,
} from "./diamondRing";
import { entries, type Entry } from "./Items";
import { glows } from "./orbGlow";
import { isLeft, placeStyle } from "./place";
import s from "./Diamonds.module.css";
import type { MenuProps } from "./types";
import { useMenuNav } from "./useMenuNav";

const px = (n: number) => `${n.toFixed(2)}px`;
const SIZES = {
  ["--s" as string]: px(S),
  ["--d" as string]: px(D),
  ["--r" as string]: px(R),
} as CSSProperties;

/** A tap this soon after opening is the second half of a double tap, not a choice. */
const TOO_SOON = 400;
const OUT_MS = 330;

/** The faces of a step-cut stone, drawn square; the button that holds them is turned 45°. */
const Cut = () => (
  <svg className={s.cut} viewBox="0 0 100 100" aria-hidden>
    <path className={s.o1} d="M0 100V0L13 13V87Z" />
    <path className={s.o2} d="M0 0H100L87 13H13Z" />
    <path className={s.o3} d="M100 0V100L87 87V13Z" />
    <path className={s.o4} d="M100 100H0L13 87H87Z" />
    <path className={s.i1} d="M13 87V13L29 29V71Z" />
    <path className={s.i2} d="M13 13H87L71 29H29Z" />
    <path className={s.i3} d="M87 13V87L71 71V29Z" />
    <path className={s.i4} d="M87 87H13L29 71H71Z" />
    <path className={s.table} d="M29 29H71V71H29Z" />
    <path
      className={s.lines}
      d="M0 0L29 29M100 0L71 29M100 100L71 71M0 100L29 71M13 13H87V87H13ZM29 29H71V71H29Z"
    />
  </svg>
);

/**
 * Storm Diamonds: the owner's floating action menu, kept move for move. A square button on its
 * corner; tap it and five more slide out from under it one after another, bottom to top, and dock
 * around its inner side; tap it again and they slide back together. In the corner of a screen the
 * button first rises off the lowest one, so there is room for it. A section turns the five over
 * to its pages, and with more than five the ring itself turns: drag it round, or tap "more".
 */
export function Diamonds({ groups, placement, role }: MenuProps) {
  const { open, setOpen, path } = useMenuNav(role);
  const left = isLeft(placement.id);
  const [view, setView] = useState<string | null>(null);
  const [phase, setPhase] = useState<"" | "out" | "in">("");
  const sel = groups.find((g) => g.id === view);
  const items: Entry[] = entries(groups, sel);
  const n = items.length;
  const tints = glows(items.map((it) => it.key));
  const more = Math.max(0, n - SHOWN);

  const rig = useRef<HTMLDivElement>(null);
  const hub = useRef<HTMLButtonElement>(null);
  const under = useRef<HTMLCanvasElement>(null);
  const over = useRef<HTMLCanvasElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const turn = useRef(0);
  const raf = useRef(0);
  const openedAt = useRef(0);
  const dragged = useRef(false);
  const later = useRef(0);

  /** Puts every page where the ring's turn says. */
  const lay = useCallback(() => {
    const all = list.current?.children;
    if (!all) return;
    for (let i = 0; i < all.length; i++) {
      const p = placeOf(i, all.length, turn.current);
      const el = all[i] as HTMLElement;
      const [x, y] = placeAt(p, left);
      el.style.setProperty("--x", px(x));
      el.style.setProperty("--y", px(y));
      el.style.setProperty("--o", shownAt(p).toFixed(3));
      el.style.setProperty("--t", namedAt(p).toFixed(3));
      el.toggleAttribute("data-off", shownAt(p) < 0.5);
    }
  }, [left]);

  const spin = useCallback(
    (to: number, ms: number) => {
      cancelAnimationFrame(raf.current);
      const from = turn.current;
      const t0 = performance.now();
      const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
      let last = Math.round(from);
      const step = (now: number) => {
        const f = still ? 1 : Math.min(1, Math.max(0, (now - t0) / ms));
        const e = f < 0.5 ? 4 * f ** 3 : 1 - (-2 * f + 2) ** 3 / 2;
        turn.current = from + (to - from) * (ms > 500 ? e : 1 - (1 - f) ** 3);
        lay();
        if (Math.round(turn.current) !== last) {
          last = Math.round(turn.current);
          navigator.vibrate?.(4);
        }
        if (f < 1) raf.current = requestAnimationFrame(step);
      };
      raf.current = requestAnimationFrame(step);
    },
    [lay],
  );
  useEffect(
    () => () => {
      cancelAnimationFrame(raf.current);
      clearTimeout(later.current);
    },
    [],
  );

  // The light behind the ring: plays once as it opens, and a wave as it turns over.
  useEffect(() => {
    const c = under.current;
    const at = rig.current;
    if (!open || !c || !over.current || !at || !hub.current) return;
    if (document.documentElement.dataset.tier === "low") return;
    const accent =
      getComputedStyle(hub.current)
        .color.match(/[\d.]+/g)
        ?.slice(0, 3) ?? [];
    const colors: (string | undefined)[] = [];
    if (phase !== "in")
      tints.forEach((g, i) => {
        const p = placeOf(i, n, 0);
        if (p < SHOWN) colors[p] = g;
      });
    return playDiamonds(
      c,
      over.current,
      {
        x: at.offsetLeft - c.offsetLeft,
        y: at.offsetTop - R - c.offsetTop,
        w: c.offsetWidth,
        h: c.offsetHeight,
        left,
        accent: accent.length === 3 ? accent.join(", ") : "255, 255, 255",
        colors,
      },
      matchMedia("(prefers-reduced-motion: reduce)").matches,
    );
    // Only opening and turning over start it; a new list of pages alone does not.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, view]);

  // Once the last page has docked the ring moves by hand, not by its opening slide.
  const [ready, setReady] = useState(false);
  if (!open && ready) setReady(false);
  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => setReady(true), OPEN_MS + 60);
    return () => clearTimeout(t);
  }, [open]);

  // After it has closed, the next opening starts from the first pages again.
  useEffect(() => {
    if (open) return;
    const t = setTimeout(() => {
      setView(null);
      setPhase("");
      turn.current = 0;
      lay();
    }, 520);
    return () => clearTimeout(t);
  }, [open, lay]);

  // Heard before useMenuNav closes the menu on a link: a drag or a double tap is no choice.
  useEffect(() => {
    if (!open) return;
    const stop = (e: MouseEvent) => {
      if (!e.detail || !list.current?.contains(e.target as Node)) return;
      if (dragged.current || performance.now() - openedAt.current < TOO_SOON) {
        e.preventDefault();
        e.stopImmediatePropagation();
      }
    };
    addEventListener("click", stop, true);
    return () => removeEventListener("click", stop, true);
  }, [open]);

  const show = (id: string | null) => {
    if (phase === "out") return;
    cancelAnimationFrame(raf.current);
    setPhase("out");
    later.current = window.setTimeout(() => {
      turn.current = 0;
      setView(id);
      setPhase("in");
    }, OUT_MS);
  };
  const toggle = () => {
    // The second half of a double tap shouldn't shut what the first half opened.
    if (open && performance.now() - openedAt.current < TOO_SOON) return;
    clearTimeout(later.current);
    if (!open) {
      openedAt.current = performance.now();
      navigator.vibrate?.(8);
    }
    setOpen(!open);
  };

  // Dragging round the button turns the ring with the finger; letting go lets it settle.
  const from = useRef<{ a: number; t: number; v: number; at: number } | null>(
    null,
  );
  const angle = (e: PointerEvent) => {
    const b = hub.current!.getBoundingClientRect();
    return (
      (Math.atan2(
        e.clientY - (b.top + b.height / 2),
        e.clientX - (b.left + b.width / 2),
      ) *
        180) /
      Math.PI
    );
  };
  const drag = {
    onPointerDown: (e: PointerEvent) => {
      dragged.current = false;
      if (!more || !ready || phase === "out") return;
      cancelAnimationFrame(raf.current);
      from.current = { a: angle(e), t: turn.current, v: 0, at: e.timeStamp };
    },
    onPointerMove: (e: PointerEvent) => {
      const f = from.current;
      if (!f) return;
      const a = angle(e);
      const by = (((a - f.a + 540) % 360) - 180) / 45;
      if (!dragged.current && Math.abs(by) < 0.14) return;
      if (!dragged.current) {
        dragged.current = true;
        e.currentTarget.setPointerCapture(e.pointerId);
      }
      f.a = a;
      const go = left ? by : -by;
      const dt = Math.max(1, e.timeStamp - f.at);
      f.v = f.v * 0.6 + (go / dt) * 0.4;
      f.at = e.timeStamp;
      const was = Math.round(f.t);
      f.t += go;
      turn.current = f.t;
      if (Math.round(f.t) !== was) navigator.vibrate?.(4);
      lay();
    },
    onPointerUp: (e: PointerEvent) => {
      const f = from.current;
      from.current = null;
      if (!f) return;
      if (!dragged.current) return spin(Math.round(turn.current), 200);
      const v = e.timeStamp - f.at > 90 ? 0 : f.v;
      const to = Math.round(turn.current + Math.max(-4, Math.min(4, v * 260)));
      spin(to, 300 + 90 * Math.abs(to - turn.current));
    },
    onPointerCancel: () => {
      if (from.current) spin(Math.round(turn.current), 260);
      from.current = null;
    },
  };

  const at = placeStyle(placement.id, S);
  const pos: CSSProperties = {
    ...SIZES,
    bottom: `calc(${String(at.bottom)} + var(--d))`,
    ...(left
      ? { left: "calc(14px + var(--d))" }
      : { right: "calc(14px + var(--d))" }),
  };
  const tab = open ? 0 : -1;

  return (
    <div
      className={[
        s.menu,
        open && s.on,
        ready && s.ready,
        phase === "out" && s.out,
        phase === "in" && s.in,
      ]
        .filter(Boolean)
        .join(" ")}
      data-menu-role={role}
      data-left={left || undefined}
    >
      <div className={s.scrim} onClick={() => setOpen(false)} aria-hidden />
      <canvas ref={under} className={s.fx} aria-hidden />
      <div ref={rig} className={s.rig} style={pos}>
        <nav
          aria-label={role === "main" ? "Main menu" : "Quick menu"}
          aria-hidden={!open}
          onWheel={(e) =>
            more &&
            ready &&
            Math.abs(e.deltaY) > 8 &&
            spin(Math.round(turn.current) + Math.sign(e.deltaY), 320)
          }
        >
          {(sel || more > 0) && (
            <div className={s.bar}>
              {sel && (
                <button
                  type="button"
                  className={s.chip}
                  tabIndex={tab}
                  onClick={() => show(null)}
                >
                  <ArrowLeft aria-hidden />
                  <b>{sel.label}</b>
                </button>
              )}
              {more > 0 && (
                <button
                  type="button"
                  className={s.chip}
                  tabIndex={tab}
                  onClick={() =>
                    ready && spin(Math.round(turn.current) + SHOWN, 1000)
                  }
                >
                  <b>{more} more</b>
                  <ChevronsUp aria-hidden />
                </button>
              )}
            </div>
          )}
          <ul key={view ?? "top"} ref={list} className={s.ring} {...drag}>
            {items.map((it, i) => {
              const p = placeOf(i, n, 0);
              const [x, y] = placeAt(p, left);
              const body = (
                <>
                  <span
                    className={s.tag}
                    data-long={it.label.length > 22 || undefined}
                  >
                    <span>
                      <b>{it.label}</b>
                      {!it.to && <ChevronRight aria-hidden />}
                    </span>
                  </span>
                  <span className={s.gem}>
                    <i className={s.run} aria-hidden />
                    <i className={s.body} aria-hidden>
                      <Cut />
                      <i className={s.glint} />
                    </i>
                    <i className={s.icon}>
                      <NavIcon name={it.icon} className="size-6" />
                    </i>
                  </span>
                </>
              );
              const on = {
                className: s.page,
                tabIndex: tab,
                draggable: false,
                onFocus: () => {
                  const to = turnTo(i, n, turn.current);
                  if (ready && to !== Math.round(turn.current)) spin(to, 420);
                },
              };
              return (
                <li
                  key={it.key}
                  className={s.slot}
                  data-off={shownAt(p) < 0.5 ? "" : undefined}
                  style={{
                    ["--g" as string]: tints[i],
                    ["--k" as string]: Math.min(p, SHOWN),
                    ["--x" as string]: px(x),
                    ["--y" as string]: px(y),
                    ["--o" as string]: shownAt(p),
                    ["--t" as string]: namedAt(p),
                  }}
                >
                  <div className={s.face}>
                    {it.to ? (
                      <Link
                        {...on}
                        href={it.to}
                        aria-current={path === it.to ? "page" : undefined}
                      >
                        {body}
                      </Link>
                    ) : (
                      <button
                        {...on}
                        type="button"
                        onClick={() => show(it.key)}
                      >
                        {body}
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </nav>
        <i className={s.ping} aria-hidden />
        <button
          ref={hub}
          type="button"
          className={s.hub}
          aria-label={open ? "Close quick menu" : "Open quick menu"}
          aria-expanded={open}
          onClick={toggle}
        >
          <span className={s.gem}>
            <i className={s.run} aria-hidden />
            <i className={s.body} aria-hidden>
              <Cut />
              <i className={s.flash} />
              <i className={s.glint} />
            </i>
            <svg className={s.bolt} viewBox="0 0 24 24" aria-hidden>
              <path d="M14.4 2.6 7.4 12.6" />
              <path d="M7.4 12.6 16.6 11.4" />
              <path d="M16.6 11.4 9.6 21.4" />
            </svg>
          </span>
        </button>
      </div>
      <canvas ref={over} className={`${s.fx} ${s.over}`} aria-hidden />
    </div>
  );
}
