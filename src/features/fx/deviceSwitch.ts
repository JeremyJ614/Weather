"use client";

import { useSyncExternalStore } from "react";

/**
 * A visitor's on/off switch for one of the live components, kept on this device. `defaultOn`
 * applies until they choose; only a choice is stored.
 */
export const SWITCH_KEYS = {
  /** SPC risk meter with the swinging needle (Dashboard and Daily Brief). */
  spcMeter: "sswx-fx-spc-meter",
  /** Snow that piles up on the Winter Center card. */
  snowPile: "sswx-fx-snow-pile",
} as const;
export type SwitchId = keyof typeof SWITCH_KEYS;
const EVENT = "sswx-fx-switch";

const read = (id: SwitchId, defaultOn: boolean) => {
  try {
    const v = localStorage.getItem(SWITCH_KEYS[id]);
    return v === null ? defaultOn : v === "on";
  } catch {
    return defaultOn;
  }
};

export function setSwitch(id: SwitchId, on: boolean) {
  try {
    localStorage.setItem(SWITCH_KEYS[id], on ? "on" : "off");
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

export const useSwitch = (id: SwitchId, defaultOn = true) =>
  useSyncExternalStore(
    subscribe,
    () => read(id, defaultOn),
    () => defaultOn,
  );
