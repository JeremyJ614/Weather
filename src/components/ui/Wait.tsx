import s from "./Wait.module.css";

/** Holds a part's place, at its own height, while its code or data is on the way. */
export function Wait({ h = 320, label }: { h?: number; label?: string }) {
  return (
    <div
      className={s.wait}
      style={{ height: h }}
      role="status"
      aria-label={label ?? "Loading"}
    />
  );
}
