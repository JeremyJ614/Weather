"use client";

import { useEffect } from "react";
import {
  read as readPlaces,
  subscribe,
  write as writePlaces,
} from "@/features/location/store";
import { KEYS, type Prefs } from "@/lib/prefs-keys";
import { useViewer } from "./useViewer";

/** Applies a theme to the page now (a theme is only two attributes). */
export function applyTheme(t: { palette: string; font: string }) {
  document.documentElement.dataset.palette = t.palette;
  document.documentElement.dataset.font = t.font;
}

/** Saves preferences on the device and, when signed in, to the account. */
export function savePrefs(p: Prefs, signedIn: boolean) {
  try {
    if (p.menus) localStorage.setItem(KEYS.menus, JSON.stringify(p.menus));
    if (p.theme) localStorage.setItem(KEYS.theme, JSON.stringify(p.theme));
    if (p.intro) localStorage.setItem(KEYS.intro, p.intro);
    if (p.toured) localStorage.setItem(KEYS.tour, "done");
    if (p.quick) localStorage.setItem(KEYS.quick, JSON.stringify(p.quick));
    if (p.units) localStorage.setItem(KEYS.units, p.units);
    if (p.dashboard)
      localStorage.setItem(KEYS.dashboard, JSON.stringify(p.dashboard));
  } catch {}
  if (p.dashboard) dispatchEvent(new Event(KEYS.dashboard));
  if (p.units) dispatchEvent(new Event(KEYS.units));
  // The menu host listens for storage events; same-tab writes don't fire one.
  if (p.menus) dispatchEvent(new StorageEvent("storage", { key: KEYS.menus }));
  if (p.quick) dispatchEvent(new StorageEvent("storage", { key: KEYS.quick }));
  if (p.theme) applyTheme(p.theme);
  if (!signedIn) return Promise.resolve(false);
  return fetch("/api/me/prefs", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(p),
  })
    .then((r) => r.ok)
    .catch(() => false);
}

const has = (k: string) => {
  try {
    return localStorage.getItem(k) != null;
  } catch {
    return true;
  }
};

/** Whose settings this device last matched with their account, and when. */
const SYNCED = "sswx-prefs-sync";
const SYNC_MS = 12 * 3600_000;
const matched = (id: string) => {
  try {
    const s = JSON.parse(localStorage.getItem(SYNCED) ?? "null");
    return s?.id === id && Date.now() - s.at < SYNC_MS;
  } catch {
    return false;
  }
};
const ready = () => {
  document.documentElement.dataset.prefs = "ready";
};

/**
 * On sign-in, fills in whatever this device hasn't chosen from the account (then twice a day at
 * most: it only ever fills gaps), and keeps saved places in step with the account as they change.
 */
export function PrefsSync() {
  const viewer = useViewer();
  const on = viewer.signedIn && !viewer.pending;
  const id = viewer.id ?? "";
  const out = !viewer.signedIn && !viewer.pending;
  useEffect(() => {
    if (!out) return;
    // Signing back in, as anyone, matches the account again.
    try {
      localStorage.removeItem(SYNCED);
    } catch {}
  }, [out]);
  useEffect(() => {
    if (!on) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let last = JSON.stringify(readPlaces());
    if (matched(id)) ready();
    else
      fetch("/api/me/prefs", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
        .then((raw) => {
          if (!live) return;
          // The server already checked these against what the app offers.
          const p = raw as Prefs;
          const fill: Prefs = {};
          if (p.menus && !has(KEYS.menus)) fill.menus = p.menus;
          if (p.theme && !has(KEYS.theme)) fill.theme = p.theme;
          if (p.intro && !has(KEYS.intro)) fill.intro = p.intro;
          if (p.quick && !has(KEYS.quick)) fill.quick = p.quick;
          if (p.units && !has(KEYS.units)) fill.units = p.units;
          if (p.dashboard && !has(KEYS.dashboard)) fill.dashboard = p.dashboard;
          if (p.toured) fill.toured = true;
          savePrefs(fill, false);
          let toured = false;
          try {
            toured = localStorage.getItem(KEYS.tour) === "done";
          } catch {}
          if (toured && !p.toured) savePrefs({ toured }, true);
          if (p.places && !readPlaces().list.length) {
            writePlaces(p.places);
            last = JSON.stringify(p.places);
          } else if (!p.places && readPlaces().list.length)
            savePrefs({ places: readPlaces() }, true);
          try {
            localStorage.setItem(
              SYNCED,
              JSON.stringify({ id, at: Date.now() }),
            );
          } catch {}
        })
        .catch(() => {})
        // The member tour waits for this, so it never replays for someone who has seen it.
        .finally(() => {
          if (live) ready();
        });
    const off = subscribe(() => {
      const now = JSON.stringify(readPlaces());
      if (now === last) return;
      last = now;
      clearTimeout(timer);
      timer = setTimeout(() => savePrefs({ places: readPlaces() }, true), 1500);
    });
    return () => {
      live = false;
      clearTimeout(timer);
      off();
    };
  }, [on, id]);
  return null;
}
