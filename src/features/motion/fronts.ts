"use client";

import { useSyncExternalStore } from "react";

/** A visitor's switch for the weather front page transition, on this device ("off" or nothing). */
export const FRONTS_KEY = "sswx-fronts";
const EVENT = "sswx-fronts";

const read = () => {
  try {
    return localStorage.getItem(FRONTS_KEY) === "off";
  } catch {
    return false;
  }
};

export function setFrontsOff(off: boolean) {
  try {
    if (off) localStorage.setItem(FRONTS_KEY, "off");
    else localStorage.removeItem(FRONTS_KEY);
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

/** True when this visitor turned the front transition off. */
export const useFrontsOff = () =>
  useSyncExternalStore(subscribe, read, () => false);
