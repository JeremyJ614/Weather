import type { CSSProperties, ReactNode } from "react";
import s from "./Honeycomb.module.css";

/**
 * A wall of hexagons that fills whatever width it is given (after Ana Tudor's responsive hex
 * grid): three in a row on a phone, more as there is room, every other row half a cell over. No
 * sizes are fixed and nothing is measured. Children are `HexCell`s.
 */
export function Honeycomb({
  children,
  className,
  as: Tag = "div",
  ...rest
}: {
  children: ReactNode;
  className?: string;
  as?: "div" | "ul";
  role?: string;
  "aria-label"?: string;
}) {
  return (
    <div className={`${s.wrap} ${className ?? ""}`}>
      <Tag className={s.comb} {...rest}>
        {children}
      </Tag>
    </div>
  );
}

/** One place in the wall. */
export function HexCell({
  children,
  as: Tag = "div",
  className,
  style,
  ...rest
}: {
  children: ReactNode;
  as?: "div" | "li";
  className?: string;
  style?: CSSProperties;
  role?: string;
  "aria-hidden"?: boolean;
}) {
  return (
    <Tag className={`${s.cell} ${className ?? ""}`} style={style} {...rest}>
      {children}
    </Tag>
  );
}

/** A hexagon standing on its point, corners rounded, traced clockwise from the top. */
function outline(inset: number, round: number) {
  const r = 100 / Math.sqrt(3) - inset;
  const at = Array.from({ length: 6 }, (_, i) => {
    const a = ((i * 60 - 90) * Math.PI) / 180;
    return [50 + r * Math.cos(a), 100 / Math.sqrt(3) + r * Math.sin(a)];
  });
  const n = (x: number) => Math.round(x * 100) / 100;
  const p = (x: number[]) => `${n(x[0])} ${n(x[1])}`;
  const toward = (a: number[], b: number[]) => {
    const k = round / Math.hypot(b[0] - a[0], b[1] - a[1]);
    return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
  };
  const mid = (a: number[], b: number[]) => [
    (a[0] + b[0]) / 2,
    (a[1] + b[1]) / 2,
  ];
  const corner = at.map((v, i) => ({
    v,
    a: toward(v, at[(i + 5) % 6]),
    b: toward(v, at[(i + 1) % 6]),
  }));
  const [top, ...more] = corner;
  const start = mid(mid(top.a, top.v), mid(top.v, top.b));
  return [
    `M${p(start)}Q${p(mid(top.v, top.b))} ${p(top.b)}`,
    ...more.map((c) => `L${p(c.a)}Q${p(c.v)} ${p(c.b)}`),
    `L${p(top.a)}Q${p(mid(top.a, top.v))} ${p(start)}Z`,
  ].join("");
}
const EDGE = outline(1.4, 11);
const INNER = outline(5.4, 9);

/**
 * The hexagon itself: its fill, its edge, a thin lit line inside, and how far along something is
 * (0 to 1) running around the edge from the top. Colors come from the CSS around it
 * (`--hex`, `--hex-edge`, `--hex-run`).
 */
export function HexFace({ run }: { run?: number }) {
  return (
    <svg className={s.face} viewBox="0 0 100 115.47" aria-hidden>
      <path className={s.body} d={EDGE} />
      <path className={s.inner} d={INNER} />
      {run !== undefined && run > 0 && (
        <path
          className={s.run}
          d={EDGE}
          pathLength={100}
          strokeDasharray={`${Math.min(1, run) * 100} 101`}
        />
      )}
    </svg>
  );
}
