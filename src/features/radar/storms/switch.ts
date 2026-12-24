import { useSyncExternalStore } from "react";

const KEY = "sswx.storms";
const heard = new Set<() => void>();
const subscribe = (f: () => void) => {
  heard.add(f);
  return () => void heard.delete(f);
};
const read = () => {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
  }
};

/** The storm tracker's switch, remembered on this device; the owner sets how it starts. */
export function useStormSwitch(start: boolean) {
  const kept = useSyncExternalStore(subscribe, read, () => "0");
  return [
    kept === null ? start : kept === "1",
    (on: boolean) => {
      try {
        localStorage.setItem(KEY, on ? "1" : "0");
      } catch {
        /* private window: it lasts as long as the page */
      }
      heard.forEach((f) => f());
    },
  ] as const;
}
