"use client";

import { useEffect, useRef } from "react";
import { useTier } from "@/features/motion/useTier";
import type { Tier } from "./stage";
import s from "./LightningBackdrop.module.css";

/**
 * The Lightning Storm behind a page's top banner (admin → Extras puts it there). The shader loads only
 * once the banner is on screen, pauses when it isn't (or the tab is hidden), and sits under a dark veil
 * so the title stays readable. It never takes taps, and with reduced motion it is one still frame.
 */
export function LightningBackdrop({
  hue,
  intensity,
  speed,
}: {
  hue: number;
  intensity: number;
  speed: number;
}) {
  const box = useRef<HTMLDivElement>(null);
  const tier = useTier() as Tier;
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let gone = false;
    let onScreen = false;
    let scene: import("./engines/lightning").Lightning | null = null;
    const sync = () => scene?.pause(!onScreen || document.hidden);
    const start = () => {
      if (scene || gone) return;
      import("./engines/lightning")
        .then((m) =>
          m.mount(
            el,
            {
              tier,
              reduced: matchMedia("(prefers-reduced-motion: reduce)").matches,
            },
            { hue, intensity, speed },
            { interactive: false },
          ),
        )
        .then((sc) => {
          if (gone) return sc.dispose();
          scene = sc;
          sync();
        })
        .catch(() => {});
    };
    const io = new IntersectionObserver(([e]) => {
      onScreen = e.isIntersecting;
      if (onScreen) start();
      sync();
    });
    io.observe(el);
    document.addEventListener("visibilitychange", sync);
    return () => {
      gone = true;
      io.disconnect();
      document.removeEventListener("visibilitychange", sync);
      scene?.dispose();
    };
  }, [tier, hue, intensity, speed]);
  return <div ref={box} className={s.bd} aria-hidden="true" />;
}
