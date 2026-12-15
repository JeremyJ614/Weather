"use client";

import { useEffect } from "react";
import { demote, tierFromHints, type Tier } from "@/lib/device/tier";
import { SnapshotKeeper } from "@/features/offline/SnapshotKeeper";

/** Registers the service worker, sets data-tier on <html> and keeps the offline copy fresh. */
export function DeviceSetup() {
  useEffect(() => {
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
      // New versions load by themselves; an offline copy says so and reloads when back.
      import("@/features/offline/fresh").then((m) =>
        m.watchFresh(navigator.serviceWorker),
      );
    }
    const nav = navigator as Navigator & {
      deviceMemory?: number;
      connection?: { saveData?: boolean };
    };
    let tier: Tier = tierFromHints({
      memoryGb: nav.deviceMemory,
      cores: nav.hardwareConcurrency,
      saveData: nav.connection?.saveData,
      reducedMotion: matchMedia("(prefers-reduced-motion: reduce)").matches,
    });
    const root = document.documentElement;
    root.dataset.tier = tier;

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
      tier = demote(tier, 1000 / times[times.length >> 1]);
      root.dataset.tier = tier;
    };
    const idle = setTimeout(() => (raf = requestAnimationFrame(step)), 2500);
    return () => {
      clearTimeout(idle);
      cancelAnimationFrame(raf);
    };
  }, []);
  // The offline page's saved forecast and alerts (production only: that is where the service worker runs).
  return process.env.NODE_ENV === "production" ? <SnapshotKeeper /> : null;
}
