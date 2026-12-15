"use client";

import { useEffect } from "react";
import { useViewer } from "@/features/account/useViewer";
import { pingFollow } from "@/app/notifications/actions";

const KEY = "sswx:follow-ping";

/**
 * W5-19: when the app opens, a signed-in member who already allowed location gets their
 * "Follow me" point refreshed (at most every 20 minutes). It never asks for permission
 * here, and the server ignores it unless following is on.
 */
export function FollowPing() {
  const viewer = useViewer();
  const on = viewer.signedIn && !viewer.pending;
  useEffect(() => {
    if (!on || !("geolocation" in navigator) || !navigator.permissions) return;
    try {
      if (Date.now() - Number(localStorage.getItem(KEY) ?? 0) < 20 * 60_000)
        return;
    } catch {
      return;
    }
    let live = true;
    navigator.permissions
      .query({ name: "geolocation" })
      .then((st) => {
        if (!live || st.state !== "granted") return;
        navigator.geolocation.getCurrentPosition(
          (p) => {
            try {
              localStorage.setItem(KEY, String(Date.now()));
            } catch {}
            void pingFollow({
              lat: p.coords.latitude,
              lon: p.coords.longitude,
            });
          },
          () => {},
          { enableHighAccuracy: false, maximumAge: 900000, timeout: 20000 },
        );
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [on]);
  return null;
}
