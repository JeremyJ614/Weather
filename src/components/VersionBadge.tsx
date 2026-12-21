import s from "./VersionBadge.module.css";

/** The app version as a holographic chrome pill (owner W14, matching Jay's Dashboard). */
export function VersionBadge({ version }: { version: string }) {
  const v = version.replace(/^v\s*/i, "");
  return (
    <span className={s.vb} role="img" aria-label={`Version ${v}`}>
      <i className={s.glow} aria-hidden />
      <span className={s.rim} aria-hidden>
        <i />
      </span>
      <span className={s.core} aria-hidden>
        <svg className={s.spark} viewBox="0 0 16 16">
          <path d="M8 0c.5 4.2 3.3 7 8 8-4.7 1-7.5 3.8-8 8-.5-4.2-3.3-7-8-8 4.7-1 7.5-3.8 8-8z" />
        </svg>
        <b className={s.v}>v</b>
        <b className={s.n}>{v}</b>
      </span>
      <i className={s.sheen} aria-hidden />
    </span>
  );
}
