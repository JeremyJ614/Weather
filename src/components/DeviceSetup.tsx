"use client";

import { useEffect } from "react";
import { readEffects, readMeasured, saveMeasured } from "@/lib/device/effects";
import { demote, tierFromHints, type Tier } from "@/lib/device/tier";

/**
 * Registers the service worker, and measures once how much this device can draw. The head script
 * (effectsBootScript) has already set data-tier from the member's choice, the last measurement or
 * what the phone says about itself; a new measurement is only taken when the old one ran out.
 */
export function DeviceSetup() {
  useEffect(() => {
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
      // New versions load by themselves; an offline copy says so and reloads when back.
      import("@/features/offline/fresh").then((m) =>
        m.watchFresh(navigator.serviceWorker),
      );
    }
    if (readEffects() !== "auto" || readMeasured(Date.now())) return;
    const nav = navigator as Navigator & {
      deviceMemory?: number;
      connection?: { saveData?: boolean };
    };
    const hinted: Tier = tierFromHints({
      memoryGb: nav.deviceMemory,
      cores: nav.hardwareConcurrency,
      saveData: nav.connection?.saveData,
      reducedMotion: matchMedia("(prefers-reduced-motion: reduce)").matches,
    });
    const root = document.documentElement;
    root.dataset.tier = hinted;
    if (hinted === "low") return;

    // Probe 90 frames once the page settles (load jank is not the phone's
    // speed); the median frame time ignores one-off long frames.
    const times: number[] = [];
    let last = 0;
    let raf = 0;
    const step = (t: number) => {
      if (last) times.push(t - last);
      last = t;
      if (times.length < 90) {
        raf = requestAnimationFrame(step);
        return;
      }
      times.sort((a, b) => a - b);
      const fps = 1000 / times[times.length >> 1];
      const tier = demote(hinted, fps);
      saveMeasured(tier, Date.now(), Math.round(fps));
      if (readEffects() === "auto") root.dataset.tier = tier;
    };
    const idle = setTimeout(() => (raf = requestAnimationFrame(step)), 2500);
    return () => {
      clearTimeout(idle);
      cancelAnimationFrame(raf);
    };
  }, []);
  return null;
}
