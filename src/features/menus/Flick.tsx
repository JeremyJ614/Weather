"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Plus } from "lucide-react";
import Link from "@/components/IntentLink";
import { NavIcon } from "@/components/NavIcon";
import type { NavGroup } from "@/lib/nav/registry";
import f from "./Fab.module.css";
import { Items, entries, type Entry } from "./Items";
import s from "./Flick.module.css";
import { fabPlace } from "./place";
import type { MenuProps } from "./types";
import { useMenuNav } from "./useMenuNav";

const R = 112;
const MAX = 5;
const MORE = "__more";
const HINTS = "sswx-flick-hints";

/** The five (or fewer) actions the fan shows; a sixth section or more folds into "All pages". */
export function flickItems(groups: NavGroup[]): Entry[] {
  const all = entries(groups);
  return all.length <= MAX
    ? all
    : [
        ...all.slice(0, MAX - 1),
        { key: MORE, label: "All pages", icon: "LayoutGrid", to: null },
      ];
}

/** Where each action sits, measured from the button's center: an arc of a quarter circle (half from the middle). */
export function flickSpots(count: number, h: string, v: string) {
  const span = h === "center" ? Math.PI : Math.PI / 2;
  return Array.from({ length: count }, (_, i) => {
    const a = count === 1 ? span / 2 : span * (i / (count - 1));
    const dx = h === "left" ? Math.cos(a) : -Math.cos(a);
    const dy = v === "top" ? Math.sin(a) : -Math.sin(a);
    return { x: Math.round(dx * R), y: Math.round(dy * R) };
  });
}

/** Nearest action to the finger, if one is within reach. */
export function flickHit(
  spots: { x: number; y: number }[],
  dx: number,
  dy: number,
  reach = 40,
) {
  let best = -1;
  let bd = reach;
  spots.forEach((p, i) => {
    const d = Math.hypot(dx - p.x, dy - p.y);
    if (d < bd) {
      bd = d;
      best = i;
    }
  });
  return best;
}

/**
 * Flick Menu: press and hold the round button, slide toward an action and let go to run it. A plain tap
 * opens the fan and it stays open for tapping.
 */
export function Flick({ groups, placement, role }: MenuProps) {
  const router = useRouter();
  const { open, setOpen, path, sub, setSub } = useMenuNav(role);
  const items = flickItems(groups);
  const h = placement.id.includes("left")
    ? "left"
    : placement.id.includes("center")
      ? "center"
      : "right";
  const v = placement.id.startsWith("top") ? "top" : "bottom";
  const spots = flickSpots(items.length, h, v);
  const [hot, setHot] = useState(-1);
  const press = useRef<{ t: number; was: boolean; moved: boolean } | null>(
    null,
  );
  const btn = useRef<HTMLButtonElement>(null);
  const [hints, setHints] = useState(() =>
    typeof localStorage === "undefined"
      ? 9
      : Number(localStorage.getItem(HINTS) || 0),
  );
  const fan = open && !sub;
  const C = 2 * Math.PI * R;
  const half = h === "center";

  const close = () => {
    setHot(-1);
    setOpen(false);
  };
  const run = (i: number) => {
    const it = items[i];
    if (!it) return;
    navigator.vibrate?.(10);
    const n = hints + 1;
    setHints(n);
    localStorage.setItem(HINTS, String(n));
    setHot(-1);
    if (it.to) {
      router.push(it.to);
      setOpen(false);
    } else setSub(it.key);
  };
  const sel = groups.find((g) => g.id === sub);
  const shown = sub === MORE ? groups : sel ? [sel] : [];
  const label = hot >= 0 ? items[hot].label : null;

  return (
    <div
      data-menu-role={role}
      data-h={h}
      data-v={v}
      className={open ? s.on : undefined}
    >
      <div className={s.scrim} onClick={close} />
      <div
        className={s.sheet}
        data-v={v}
        aria-hidden={!sub}
        aria-label={sel?.label ?? "All pages"}
      >
        {shown.map((g) => (
          <div key={g.id}>
            {shown.length > 1 && <p className={s.h}>{g.label}</p>}
            <Items group={g} path={path} className={s.mi} tabbable={!!sub} />
          </div>
        ))}
      </div>
      <p
        className={s.lab}
        data-v={v}
        data-hot={hot >= 0 || undefined}
        aria-hidden
        style={{ opacity: fan && (hot >= 0 || hints < 4) ? 1 : 0 }}
      >
        {label ?? "Hold and slide, or tap"}
      </p>
      <div
        className={`${s.anchor} ${fabPlace(placement.id, f)}`}
        data-fan={fan || undefined}
      >
        <svg
          className={s.arc}
          width={2 * (R + 44)}
          height={2 * (R + 44)}
          viewBox={`${-(R + 44)} ${-(R + 44)} ${2 * (R + 44)} ${2 * (R + 44)}`}
          style={{
            transform: `scale(${h === "left" ? -1 : 1}, ${v === "top" ? -1 : 1})`,
          }}
          aria-hidden
        >
          <circle
            className={s.track}
            r={R}
            style={{
              strokeDasharray: fan ? `${half ? C / 2 : C / 4} ${C}` : `0 ${C}`,
              strokeDashoffset: -C / 2,
            }}
          />
          <circle
            className={s.rim}
            r={R + 32}
            style={{
              strokeDasharray: fan
                ? `${(half ? C / 2 : C / 4) * ((R + 32) / R)} ${C * 2}`
                : `0 ${C * 2}`,
              strokeDashoffset: (-C / 2) * ((R + 32) / R),
            }}
          />
        </svg>
        {items.map((it, i) =>
          it.to ? (
            <Link
              key={it.key}
              href={it.to}
              className={s.it}
              data-hot={hot === i || undefined}
              aria-label={it.label}
              aria-current={path === it.to ? "page" : undefined}
              tabIndex={fan ? 0 : -1}
              style={{
                transitionDelay: fan ? `${i * 30}ms` : "0ms",
                transform: fan
                  ? `translate(${spots[i].x}px, ${spots[i].y}px) scale(${hot === i ? 1.18 : 1})`
                  : undefined,
              }}
            >
              <NavIcon name={it.icon} className="size-5" />
            </Link>
          ) : (
            <button
              key={it.key}
              type="button"
              className={s.it}
              data-hot={hot === i || undefined}
              aria-label={it.label}
              tabIndex={fan ? 0 : -1}
              onClick={() => run(i)}
              style={{
                transitionDelay: fan ? `${i * 30}ms` : "0ms",
                transform: fan
                  ? `translate(${spots[i].x}px, ${spots[i].y}px) scale(${hot === i ? 1.18 : 1})`
                  : undefined,
              }}
            >
              <NavIcon name={it.icon} className="size-5" />
            </button>
          ),
        )}
        <button
          ref={btn}
          type="button"
          className={`${f.fab} ${s.fab}`}
          style={{ position: "absolute", inset: 0 }}
          aria-label={open ? "Close quick actions" : "Quick actions"}
          aria-expanded={open}
          aria-haspopup="menu"
          data-on={open || undefined}
          onContextMenu={(e) => e.preventDefault()}
          onPointerDown={(e) => {
            if (e.button !== 0 && e.pointerType === "mouse") return;
            e.currentTarget.setPointerCapture(e.pointerId);
            press.current = {
              t: performance.now(),
              was: open && !sub,
              moved: false,
            };
            if (sub) setSub(null);
            else if (!open) setOpen(true);
          }}
          onPointerMove={(e) => {
            const p = press.current;
            const b = btn.current;
            if (!p || !b || !fan) return;
            const r = b.getBoundingClientRect();
            const dx = e.clientX - (r.left + r.width / 2);
            const dy = e.clientY - (r.top + r.height / 2);
            if (Math.hypot(dx, dy) > 12) p.moved = true;
            const next = flickHit(spots, dx, dy);
            if (next !== hot) {
              setHot(next);
              if (next >= 0) navigator.vibrate?.(4);
            }
          }}
          onPointerUp={() => {
            const p = press.current;
            press.current = null;
            if (!p) return;
            if (hot >= 0) return run(hot);
            const tap = performance.now() - p.t < 450 && !p.moved;
            if (tap) {
              if (p.was) close();
            } else close();
          }}
          onPointerCancel={() => {
            press.current = null;
            close();
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              if (open) close();
              else setOpen(true);
            }
          }}
        >
          <Plus aria-hidden />
        </button>
      </div>
    </div>
  );
}
