"use client";

import { useEffect } from "react";

/** Keeps the screen on while `on`: a presenter's phone must not go to sleep mid-sentence. */
export function useAwake(on = true) {
  useEffect(() => {
    if (!on) return;
    let lock: WakeLockSentinel | null = null;
    let live = true;
    const ask = () =>
      void navigator.wakeLock
        ?.request("screen")
        .then((l) => {
          if (live) lock = l;
          else void l.release();
        })
        .catch(() => {});
    const back = () => !document.hidden && ask();
    ask();
    document.addEventListener("visibilitychange", back);
    return () => {
      live = false;
      document.removeEventListener("visibilitychange", back);
      void lock?.release().catch(() => {});
    };
  }, [on]);
}
