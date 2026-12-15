"use client";

import { useSyncExternalStore } from "react";
import { unitsFor, type Units } from "@/lib/units";

export const UNITS_KEY = "sswx-units";
const EVENT = "sswx-units";

export const parseUnits = (raw: string | null): Units | null =>
  raw === "us" || raw === "metric" ? raw : null;

function read(): Units {
  try {
    const saved = parseUnits(localStorage.getItem(UNITS_KEY));
    if (saved) return saved;
  } catch {}
  return unitsFor(
    typeof navigator === "undefined" ? undefined : navigator.language,
  );
}

export function setUnits(u: Units) {
  try {
    localStorage.setItem(UNITS_KEY, u);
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

/** The visitor's unit system; US on the server so the first paint matches, then their own. */
export const useUnits = (): Units =>
  useSyncExternalStore(subscribe, read, () => "us");
