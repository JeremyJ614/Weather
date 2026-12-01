"use client";

import type { CSSProperties, ReactNode } from "react";
import s from "./CosmicBar.module.css";

type T = { id: string; label: string; icon?: ReactNode };
type Theme = "snow" | "ocean" | "fire" | "leaf";

/** How many bits of weather fly inside a button, by scene. */
const COUNT: Record<Theme, number> = {
  snow: 16,
  ocean: 18,
  fire: 12,
  leaf: 12,
};
/** Steady pseudo-random 0..1 (the same on the server and the phone, so nothing jumps). */
const r = (i: number, k: number) => {
  const x = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453;
  return x - Math.floor(x);
};

/**
 * Subtabs as 3D glowing buttons (Fix list #44 item 4, after the owner's "cosmic 3D galaxy
 * button"): a spark runs round each edge, and the chosen one lifts, glows and fills with its
 * page's weather: snow on the Winter Center (#528AAE), rain over sea-temperature colors on the
 * Tropical Outlook, a small fire on the Fire Center, falling leaves and spores on AQI & Pollen.
 * Every tab stays in view, wrapping onto more rows instead of scrolling sideways.
 */
export default function CosmicBar({
  label,
  tabs,
  active,
  onSelect,
  theme,
}: {
  label: string;
  tabs: T[];
  active?: string;
  onSelect: (id: string) => void;
  theme: Theme;
}) {
  return (
    <div role="tablist" aria-label={label} className={s.bar} data-scene={theme}>
      {tabs.map((t) => {
        const on = t.id === active;
        return (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`tab-${t.id}`}
            aria-selected={on}
            aria-controls={`panel-${t.id}`}
            onClick={() => onSelect(t.id)}
            className={s.btn}
          >
            <span className={s.spark} aria-hidden />
            <span className={s.backdrop} aria-hidden />
            <span className={s.scene} aria-hidden>
              {theme === "fire" && (
                <>
                  <i
                    className={s.flame}
                    style={{
                      ["--x" as string]: "38%",
                      ["--d" as string]: "1.1s",
                    }}
                  />
                  <i
                    className={s.flame}
                    style={{
                      ["--x" as string]: "52%",
                      ["--d" as string]: "1.4s",
                    }}
                  />
                  <i
                    className={s.flame}
                    style={{
                      ["--x" as string]: "64%",
                      ["--d" as string]: "0.9s",
                    }}
                  />
                  <i className={s.core} />
                </>
              )}
              {Array.from({ length: COUNT[theme] }, (_, i) => (
                <i
                  key={i}
                  className={s.bit}
                  style={
                    {
                      "--x": `${Math.round(r(i, 1) * 100)}%`,
                      "--size": `${(theme === "ocean" ? 1 : 2) + Math.round(r(i, 2) * 3)}px`,
                      "--dur": `${(theme === "ocean" ? 0.7 : theme === "fire" ? 1.6 : 3.2) + r(i, 3) * (theme === "ocean" ? 0.6 : 3)}s`,
                      "--delay": `${-(r(i, 4) * 6).toFixed(2)}s`,
                      "--sway": `${Math.round((r(i, 5) - 0.5) * 30)}px`,
                      "--spin": `${Math.round(r(i, 6) * 540 - 270)}deg`,
                      "--a": (0.45 + r(i, 7) * 0.5).toFixed(2),
                    } as CSSProperties
                  }
                />
              ))}
            </span>
            <span className={s.text}>
              {t.icon}
              {t.label}
            </span>
          </button>
        );
      })}
    </div>
  );
}
