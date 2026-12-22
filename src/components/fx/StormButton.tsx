"use client";

import Link from "@/components/IntentLink";
import { useRef, type ReactNode, type PointerEvent } from "react";
import { useLive } from "@/features/maps/warnfxStore";
import s from "./StormButton.module.css";

type Common = {
  children: ReactNode;
  className?: string;
  /** The class for the plain button shown when the owner switches the effect off. */
  plain?: string;
};

/**
 * The one big call to action. A conic border turns through the storm colors like a mesocyclone
 * with a blurred twin for glow; a tap flashes twice like lightning and sends three pressure rings
 * out from the exact point touched. Use it once per screen, or it loses its power.
 */
export function StormButton(
  props: Common &
    (
      | { href: string; onClick?: () => void }
      | { href?: undefined; onClick?: () => void; disabled?: boolean }
    ),
) {
  const face = useRef<HTMLSpanElement>(null);
  const root = useRef<HTMLElement>(null);
  const live = useLive("stormButton");

  const fire = (e: PointerEvent) => {
    const f = face.current;
    if (!f || window.matchMedia("(prefers-reduced-motion: reduce)").matches)
      return;
    const r = f.getBoundingClientRect();
    const x = e.clientX ? e.clientX - r.left : r.width / 2;
    const y = e.clientY ? e.clientY - r.top : r.height / 2;
    f.style.setProperty("--x", `${x}px`);
    f.style.setProperty("--y", `${y}px`);
    const el = root.current;
    el?.classList.remove(s.hit);
    void el?.offsetWidth;
    el?.classList.add(s.hit);
    for (let i = 0; i < 3; i++) {
      const ring = document.createElement("span");
      ring.className = s.ring;
      ring.style.left = `${x}px`;
      ring.style.top = `${y}px`;
      ring.style.animationDelay = `${i * 120}ms`;
      f.appendChild(ring);
      window.setTimeout(() => ring.remove(), 1200 + i * 120);
    }
  };

  if (!live) {
    const cls = props.plain ?? props.className;
    return props.href !== undefined ? (
      <Link href={props.href} className={cls} onClick={props.onClick}>
        {props.children}
      </Link>
    ) : (
      <button
        type="button"
        className={cls}
        disabled={props.disabled}
        onClick={props.onClick}
      >
        {props.children}
      </button>
    );
  }
  const inner = (
    <>
      <span className={`${s.spin} ${s.glow}`} aria-hidden />
      <span className={s.spin} aria-hidden />
      <span className={s.face} ref={face}>
        <span className={s.content}>{props.children}</span>
        <span className={s.flash} aria-hidden />
      </span>
    </>
  );
  const cls = `${s.btn} ${props.className ?? ""}`;
  if (props.href !== undefined)
    return (
      <Link
        href={props.href}
        className={cls}
        ref={root as React.Ref<HTMLAnchorElement>}
        onPointerDown={fire}
        onClick={props.onClick}
      >
        {inner}
      </Link>
    );
  return (
    <button
      type="button"
      className={cls}
      ref={root as React.Ref<HTMLButtonElement>}
      disabled={props.disabled}
      onPointerDown={fire}
      onClick={props.onClick}
    >
      {inner}
    </button>
  );
}
