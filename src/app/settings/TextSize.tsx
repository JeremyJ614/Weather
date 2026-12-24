"use client";

import { useEffect, useState } from "react";
import { ALargeSmall } from "lucide-react";
import { chooseText, readText, type TextSize as Size } from "@/lib/device/text";
import e from "./Effects.module.css";
import s from "./Settings.module.css";

const SIZES: { id: Size; name: string; times: number }[] = [
  { id: "std", name: "Standard", times: 1 },
  { id: "lg", name: "Large", times: 1.12 },
  { id: "xl", name: "Largest", times: 1.25 },
];

/** Account Settings → Text size. The page around it changes with the tap, so it is its own preview. */
export function TextSize() {
  const [now, setNow] = useState<Size | null>(null);
  useEffect(() => {
    const t = setTimeout(() => setNow(readText()));
    return () => clearTimeout(t);
  }, []);
  return (
    <section className={s.card} aria-labelledby="text-h">
      <header>
        <ALargeSmall aria-hidden />
        <h2 id="text-h">Text size</h2>
        <small>This device only</small>
      </header>
      <div className={e.levels} role="group" aria-label="Text size">
        {SIZES.map((x) => (
          <button
            key={x.id}
            type="button"
            aria-pressed={now === x.id}
            onClick={() => {
              chooseText(x.id);
              setNow(x.id);
            }}
          >
            <span className={e.sample} aria-hidden>
              {/* Drawn at its own size, whatever the page is set to. */}
              <svg viewBox="0 0 100 74">
                <text x="50" y="40" style={{ fontSize: 26 * x.times }}>
                  72°
                </text>
                <text x="50" y="60" style={{ fontSize: 11 * x.times }}>
                  Feels like 74
                </text>
              </svg>
            </span>
            <b>{x.name}</b>
          </button>
        ))}
      </div>
      <p className={s.muted}>
        Changes the words on every page. Maps and shared pictures keep their own
        sizes.
      </p>
    </section>
  );
}
