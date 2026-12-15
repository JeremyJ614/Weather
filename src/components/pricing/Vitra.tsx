"use client";

import { useTilt } from "./useTilt";
import s from "./Vitra.module.css";

/**
 * Vitra Glass Pricing (Z4-30): plans as panes of water glass over a real storm photo. Each pane
 * blurs and brightens the photo behind it, tilts toward the pointer with a moving glare and wears
 * an iridescent rim. The photo is darkened under the text so it always reads.
 */
export function VitraStage({
  photo,
  credit,
  children,
}: {
  photo: string;
  credit: string;
  children: React.ReactNode;
}) {
  return (
    <section className={s.stage}>
      <span
        className={s.photo}
        style={{ backgroundImage: `url(${photo})` }}
        aria-hidden
      />
      <span className={s.shade} aria-hidden />
      <div className={s.inner}>{children}</div>
      <small className={s.credit}>Photo: {credit}</small>
    </section>
  );
}

export function VitraCard({
  children,
  active = false,
  onClick,
  label,
  className = "",
}: {
  children: React.ReactNode;
  active?: boolean;
  /** A pane that picks something is a button; without it, a plain pane. */
  onClick?: () => void;
  label?: string;
  className?: string;
}) {
  const { ref, onPointerMove, onPointerLeave } = useTilt<HTMLDivElement>(7);
  const body = (
    <>
      <span className={s.glare} aria-hidden />
      {children}
      <span className={s.rim} aria-hidden />
    </>
  );
  return (
    <div
      ref={ref}
      onPointerMove={onPointerMove}
      onPointerLeave={onPointerLeave}
      className={`${s.tilt} ${className}`}
      data-active={active || undefined}
    >
      {onClick ? (
        <button
          type="button"
          className={s.pane}
          aria-pressed={active}
          aria-label={label}
          onClick={onClick}
        >
          {body}
        </button>
      ) : (
        <div className={s.pane}>{body}</div>
      )}
    </div>
  );
}
