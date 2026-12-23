"use client";

import { useEffect } from "react";
import { usePlaces } from "@/features/location/usePlaces";
import { pollWhileVisible } from "@/lib/client/poll";

/**
 * Keeps the offline page's saved copy fresh while the app is open (W5-34). Renders nothing.
 * Runs a few seconds after the page settles, then every five minutes while the tab is visible,
 * and does nothing offline.
 */
export function SnapshotKeeper() {
  const { active } = usePlaces();
  const lat = active?.lat;
  const lon = active?.lon;
  const label = active?.label;
  useEffect(() => {
    if (lat == null || lon == null || !label) return;
    const run = () => {
      if (navigator.onLine)
        import("./snapshot")
          .then((m) => m.keepSnapshot({ label, lat, lon }))
          .catch(() => {});
    };
    // After the page has what it needs, so this never competes with the first paint.
    const wait = setTimeout(() => {
      stop = pollWhileVisible(run, 5 * 60_000);
    }, 6000);
    let stop = () => {};
    return () => {
      clearTimeout(wait);
      stop();
    };
  }, [lat, lon, label]);
  return null;
}
