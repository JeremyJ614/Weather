"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import {
  PAGES,
  SITE_DEFAULT,
  cleanSite,
  type SiteFx,
  type Viewer,
} from "@/lib/warnfx";

/** A visitor's own choice for warning map motion, on this device (Settings and the chip on each map). */
export const WARNFX_KEY = "sswx-warnfx";
const EVENT = "sswx-warnfx";
const NONE: Viewer = { off: false, offPages: [] };

/** Reads the saved choice safely; anything odd means no choice. */
export function parseViewer(raw: string | null): Viewer {
  try {
    const o = JSON.parse(raw ?? "null") as Partial<Viewer> | null;
    return {
      off: o?.off === true,
      offPages: Array.isArray(o?.offPages)
        ? o.offPages.filter((p): p is string => typeof p === "string")
        : [],
    };
  } catch {
    return NONE;
  }
}

let last: { raw: string | null; v: Viewer } = { raw: null, v: NONE };
function read(): Viewer {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(WARNFX_KEY);
  } catch {}
  if (raw !== last.raw) last = { raw, v: parseViewer(raw) };
  return last.v;
}

function write(v: Viewer) {
  try {
    localStorage.setItem(WARNFX_KEY, JSON.stringify(v));
  } catch {}
  dispatchEvent(new Event(EVENT));
}

const subscribe = (cb: () => void) => {
  addEventListener(EVENT, cb);
  addEventListener("storage", cb);
  return () => {
    removeEventListener(EVENT, cb);
    removeEventListener("storage", cb);
  };
};

export const useViewerFx = (): Viewer =>
  useSyncExternalStore(subscribe, read, () => NONE);

/** Every warning map on or off for this visitor (the one button). */
export const setAllFx = (off: boolean) =>
  write({ off, offPages: off ? read().offPages : [] });

/** One page's warning map on or off for this visitor. */
export function setPageFx(page: string, off: boolean) {
  const v = read();
  const rest = v.offPages.filter((p) => p !== page);
  write({ off: false, offPages: off ? [...rest, page] : rest });
  // Turning one page on while everything was off keeps the others off.
  if (!off && v.off) {
    write({
      off: false,
      offPages: PAGES.map((p) => p.id as string).filter((p) => p !== page),
    });
  }
}

// The owner's settings, fetched once per visit.
let shared: Promise<SiteFx> | null = null;
const load = () =>
  (shared ??= fetch("/api/warnfx")
    .then((r) => (r.ok ? r.json() : SITE_DEFAULT))
    .then(cleanSite)
    .catch(() => SITE_DEFAULT));

export function useSiteFx(): SiteFx {
  const [fx, setFx] = useState<SiteFx>(SITE_DEFAULT);
  useEffect(() => {
    let on = true;
    void load().then((v) => on && setFx(v));
    return () => {
      on = false;
    };
  }, []);
  return fx;
}
