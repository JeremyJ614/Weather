"use client";

import { useEffect, useRef, useState } from "react";
import { everyMs } from "@/lib/motion/clock";
import type { Mic } from "./mic";
import s from "../Newsroom.module.css";

/** A microphone's level, with plain words when `say` is on. */
export function Meter({ mic, say }: { mic: Mic; say?: boolean }) {
  const bar = useRef<HTMLElement>(null);
  const [word, setWord] = useState("Say something");
  useEffect(() => {
    const el = bar.current;
    if (!el) return;
    let [best, since] = [0, 0];
    return everyMs(el, 50, () => {
      // Decibels, the way ears hear: −50 at the left, 0 at the right.
      const k = Math.max(
        0,
        Math.min(1, 1 + Math.log10(mic.level + 1e-6) / 2.5),
      );
      el.style.transform = `scaleX(${k})`;
      const now = performance.now();
      const hot = now - mic.hot < 900;
      el.dataset.hot = hot ? "1" : "";
      best = Math.max(best * 0.985, mic.level);
      if (!say || now - since < 400) return;
      since = now;
      setWord(
        hot
          ? "Too loud: back off a little"
          : best < 0.012
            ? "Say something"
            : best < 0.07
              ? "Quiet: move closer to the microphone"
              : "Sounds good",
      );
    });
  }, [mic, say]);
  return (
    <span className={s.meterbox}>
      <span className={s.meter} aria-hidden>
        <i ref={bar} />
      </span>
      {say && <em role="status">{word}</em>}
    </span>
  );
}
