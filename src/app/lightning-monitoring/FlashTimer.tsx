"use client";

import { useEffect, useRef, useState } from "react";
import { Volume2, Zap } from "lucide-react";
import { flashMiles } from "@/lib/lightning/around";
import s from "./Lightning.module.css";

/** Count from a flash to its thunder: tap when you see it, tap again when you hear it. */
export function FlashTimer() {
  const start = useRef(0);
  const [on, setOn] = useState(false);
  const [sec, setSec] = useState<number | null>(null);
  useEffect(() => {
    if (!on) return;
    const t = setInterval(() => {
      const v = (performance.now() - start.current) / 1000;
      setSec(v);
      // Thunder is rarely heard past 15 miles or so; stop counting there.
      if (v > 75) setOn(false);
    }, 100);
    return () => clearInterval(t);
  }, [on]);
  const tap = () => {
    if (on) {
      setSec((performance.now() - start.current) / 1000);
      setOn(false);
    } else {
      start.current = performance.now();
      setSec(0);
      setOn(true);
    }
  };
  const mi = sec == null ? null : flashMiles(sec);
  const far = !on && sec != null && sec > 75;
  return (
    <section className={s.card}>
      <h3>How far was that flash?</h3>
      <p className={s.read}>
        Tap when you see lightning, then tap again when you hear its thunder.
      </p>
      <button
        type="button"
        className={s.flash}
        data-on={on || undefined}
        onClick={tap}
      >
        {on ? <Volume2 aria-hidden /> : <Zap aria-hidden />}
        <b>
          {on ? "I hear it" : sec == null ? "I saw a flash" : "Time another"}
        </b>
      </button>
      {mi != null && (
        <div className={s.flashOut} aria-live={on ? "off" : "polite"}>
          <p>
            <b>{mi.toFixed(1)}</b> miles
          </p>
          <span>
            {on
              ? `${sec!.toFixed(1)} seconds and counting`
              : far
                ? "Too far to hear. It's more than 15 miles away."
                : mi <= 10
                  ? `${sec!.toFixed(1)} seconds. That's within striking distance: get inside now.`
                  : `${sec!.toFixed(1)} seconds. Outside 10 miles, but if you can hear it, head in.`}
          </span>
        </div>
      )}
    </section>
  );
}
