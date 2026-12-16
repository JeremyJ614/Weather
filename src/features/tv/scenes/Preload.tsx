import s from "./Preload.module.css";

/**
 * The veil a satellite scene shows while its frames fill (fix list 6): the map stays dark and
 * calm, a ring counts the frames in, then the veil lifts and the whole loop plays from memory.
 */
export function Preload({
  n,
  of,
  label,
  up,
}: {
  n: number;
  of: number;
  label: string;
  up: boolean;
}) {
  const k = of ? n / of : 0;
  return (
    <div className={s.veil} data-up={up || undefined} aria-hidden={up}>
      <div className={s.box}>
        <svg viewBox="0 0 100 100" className={s.ring}>
          <circle cx="50" cy="50" r="44" className={s.track} />
          <circle
            cx="50"
            cy="50"
            r="44"
            className={s.fill}
            style={{ strokeDashoffset: 276.5 * (1 - k) }}
          />
        </svg>
        <b>{Math.round(k * 100)}%</b>
        <span>{label}</span>
        <small>
          {n} of {of} frames ready
        </small>
      </div>
    </div>
  );
}
