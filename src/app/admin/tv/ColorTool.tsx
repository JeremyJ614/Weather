"use client";

import { useState } from "react";
import s from "./TvAdmin.module.css";

/** Wraps the selected words of a textarea in [#hex]…[/] so the ticker colors them. */
export function ColorTool({
  area,
  onText,
}: {
  area: React.RefObject<HTMLTextAreaElement | null>;
  onText: (t: string) => void;
}) {
  const [c, setC] = useState("#f5c86b");
  return (
    <div className={s.tool}>
      <input
        type="color"
        value={c}
        onChange={(e) => setC(e.target.value)}
        aria-label="Word color"
      />
      <button
        type="button"
        className={s.mini}
        onClick={() => {
          const el = area.current;
          if (!el) return;
          const { selectionStart: a, selectionEnd: b, value } = el;
          if (a === b) return;
          onText(
            `${value.slice(0, a)}[${c}]${value.slice(a, b)}[/]${value.slice(b)}`,
          );
        }}
      >
        Color the selected words
      </button>
      <button
        type="button"
        className={s.mini}
        onClick={() =>
          area.current &&
          onText(area.current.value.replace(/\[#[0-9a-f]{6}\]|\[\/\]/gi, ""))
        }
      >
        Clear colors
      </button>
    </div>
  );
}
