import { pick, type Colors } from "@/lib/colors/pick";
import { STORM_RAMP } from "@/lib/radar/storms";
import s from "./Storms.module.css";

/** What the ring colors mean, drawn as the discs themselves. */
export function StormKey({
  colors,
  note = true,
}: {
  colors: Colors | undefined;
  note?: boolean;
}) {
  return (
    <div className={s.key}>
      <ul>
        {STORM_RAMP.map((r, i) => (
          <li
            key={r.key}
            style={{ "--c": pick(colors, r.key, r.def) } as React.CSSProperties}
          >
            <svg viewBox="0 0 34 34" aria-hidden>
              <circle cx="17" cy="17" r="10" />
              <path d="M17 10.6l4.8 11.8-4.8-2.7-4.8 2.7z" />
              {i > 1 && (
                <path
                  className={s.spin}
                  d="M31.6 19.3A15 15 0 0 1 12.200 31.200M2.400 14.700A15 15 0 0 1 21.800 2.800"
                />
              )}
            </svg>
            {r.label}
          </li>
        ))}
      </ul>
      {note && (
        <p>
          Tap a storm for its path, or a town for when the next one gets there.
          Times come from each storm&apos;s last scans: storms turn, speed up
          and fade, so for warnings go by the National Weather Service.
        </p>
      )}
    </div>
  );
}
