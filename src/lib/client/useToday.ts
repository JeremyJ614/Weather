"use client";

import { useSyncExternalStore } from "react";

const watch = (cb: () => void) => {
  const t = setInterval(cb, 60_000);
  document.addEventListener("visibilitychange", cb);
  return () => {
    clearInterval(t);
    document.removeEventListener("visibilitychange", cb);
  };
};

/**
 * Today's date ("2026-12-22") in the zone a page keeps its days in. A page can be served from the
 * edge a day after it was made, and a phone can be left open past midnight: `built` (the date the
 * page was made with) shows first, then the real one, which turns over by itself.
 */
export const useToday = (built: string, timeZone: string) =>
  useSyncExternalStore(
    watch,
    () => new Date().toLocaleDateString("en-CA", { timeZone }),
    () => built,
  );
