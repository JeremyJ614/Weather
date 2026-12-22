import s from "./Rivers.module.css";

/** A glass of the river: `h` (0 to 1) full, its water always moving. */
export function Tank({ h, small }: { h: number; small?: boolean }) {
  return (
    <span
      className={small ? s.vial : s.tank}
      aria-hidden
      style={{ ["--h" as string]: Math.max(0.03, Math.min(0.94, h)) }}
    >
      <span className={s.water}>
        <svg viewBox="0 0 240 20" preserveAspectRatio="none">
          <path d="M0,9q15,-9 30,0t30,0t30,0t30,0t30,0t30,0t30,0t30,0V20H0Z" />
        </svg>
        <i />
      </span>
    </span>
  );
}
