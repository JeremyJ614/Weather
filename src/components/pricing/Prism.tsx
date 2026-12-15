"use client";

import { useTilt } from "./useTilt";
import s from "./Prism.module.css";

/**
 * Prism Monolith Pricing (Z4-29): a plan card cut like an optical prism, with beveled corners,
 * facets that catch the light and a rainbow edge that refracts toward the pointer as the card
 * tilts in 3D. Wraps the plan's own button, so choosing and checkout stay as they were.
 */
export function PrismCard({
  children,
  active = false,
  tone,
  className = "",
}: {
  children: React.ReactNode;
  active?: boolean;
  /** The card's own light (a CSS color); the site's accent when left out. */
  tone?: string;
  className?: string;
}) {
  const { ref, onPointerMove, onPointerLeave } = useTilt<HTMLDivElement>(8);
  return (
    <div
      ref={ref}
      onPointerMove={onPointerMove}
      onPointerLeave={onPointerLeave}
      className={`${s.prism} ${className}`}
      data-active={active || undefined}
      style={tone ? ({ "--tone": tone } as React.CSSProperties) : undefined}
    >
      <div className={s.body}>
        <span className={s.facetA} aria-hidden />
        <span className={s.facetB} aria-hidden />
        <span className={s.sheen} aria-hidden />
        {children}
        <span className={s.edge} aria-hidden />
      </div>
    </div>
  );
}

/** The billing switch: a lit thumb that springs between Monthly and Yearly. */
export function BillingToggle<C extends string>({
  value,
  options,
  onChange,
  label = "Billing",
}: {
  value: C;
  options: { id: C; label: string; note?: string }[];
  onChange: (c: C) => void;
  label?: string;
}) {
  const at = Math.max(
    0,
    options.findIndex((o) => o.id === value),
  );
  return (
    <div
      className={s.toggle}
      role="group"
      aria-label={label}
      style={
        {
          "--n": options.length,
          "--at": at,
        } as React.CSSProperties
      }
    >
      <span className={s.thumb} aria-hidden />
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          aria-pressed={o.id === value}
          onClick={() => onChange(o.id)}
        >
          {o.label}
          {o.note && <em>{o.note}</em>}
        </button>
      ))}
    </div>
  );
}
