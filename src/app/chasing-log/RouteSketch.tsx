import { decodeSketch, sketchPath } from "./sketch";
import s from "./ChaseLog.module.css";

/**
 * A chase's route in a small glowing sketch (from the 48 point polyline saved with the chase):
 * a soft halo under a bright line, the start as a hollow dot and the end as a filled one. The
 * colour is the strongest tornado's rating colour.
 */
export function RouteSketch({
  sketch,
  color,
  w = 76,
  h = 46,
}: {
  sketch: string | null | undefined;
  color: string;
  w?: number;
  h?: number;
}) {
  const p = sketchPath(decodeSketch(sketch), w, h);
  if (!p)
    return (
      <span
        className={s.sketchNone}
        style={{ width: w, height: h }}
        aria-hidden
      />
    );
  return (
    <svg
      className={s.sketch}
      width={w}
      height={h}
      viewBox={`0 0 ${w} ${h}`}
      aria-hidden
      style={{ color }}
    >
      <path d={p.d} className={s.sketchGlow} />
      <path d={p.d} className={s.sketchLine} />
      <circle
        cx={p.start[0]}
        cy={p.start[1]}
        r="2.4"
        className={s.sketchStart}
      />
      <circle cx={p.end[0]} cy={p.end[1]} r="2.6" className={s.sketchEnd} />
    </svg>
  );
}
