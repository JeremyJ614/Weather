"use client";

import s from "./Social.module.css";

/**
 * A scene's "multi" option (owner N5): a checkbox group stored as the picked values joined by
 * commas ("TO,SV"). The last box left on cannot be turned off, so there is always a pick.
 */
export default function MultiPick({
  label,
  choices,
  value,
  pick,
}: {
  label: string;
  choices: [string, string][];
  value: string;
  pick: (v: string) => void;
}) {
  const on = value.split(",").filter(Boolean);
  return (
    <div className={s.multi} role="group" aria-label={label}>
      <span>{label}</span>
      <div className={s.multiRow}>
        {choices.map(([val, name]) => {
          const checked = on.includes(val);
          return (
            <label key={val} className={s.check}>
              <input
                type="checkbox"
                checked={checked}
                disabled={checked && on.length === 1}
                onChange={() => {
                  const next = choices
                    .map(([c]) => c)
                    .filter((c) => (c === val ? !checked : on.includes(c)));
                  if (next.length) pick(next.join(","));
                }}
              />
              {name}
            </label>
          );
        })}
      </div>
    </div>
  );
}
