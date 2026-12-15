"use client";

import { useSyncExternalStore } from "react";

/**
 * A visitor's own alert lines, kept on this device: a high temperature (°F) and a wind speed
 * (knots). Nothing is stored until they set one. The Daily Brief checks the next 24 hours
 * against them.
 */
export type Lines = { tempF: number | null; windKt: number | null };
const KEY = "sswx-lines";
const EVENT = "sswx-lines";
const NONE: Lines = { tempF: null, windKt: null };

export function parseLines(raw: string | null): Lines {
  try {
    const j = raw ? JSON.parse(raw) : null;
    const num = (v: unknown, lo: number, hi: number) =>
      typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi
        ? v
        : null;
    return { tempF: num(j?.tempF, -40, 140), windKt: num(j?.windKt, 0, 150) };
  } catch {
    return NONE;
  }
}

let cache: { raw: string | null; value: Lines } = { raw: null, value: NONE };
function read(): Lines {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {}
  if (raw !== cache.raw) cache = { raw, value: parseLines(raw) };
  return cache.value;
}

export function setLines(next: Partial<Lines>) {
  const merged = { ...read(), ...next };
  try {
    if (merged.tempF === null && merged.windKt === null)
      localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, JSON.stringify(merged));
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

export const useLines = (): Lines =>
  useSyncExternalStore(subscribe, read, () => NONE);

/** First hour in `hours` at or past each line, for the Daily Brief. */
export function crossings(
  hours: { start: string; temp: number; windMph: number }[],
  lines: Lines,
): {
  temp: { start: string; value: number } | null;
  wind: { start: string; value: number } | null;
} {
  const kt = (mph: number) => mph * 0.868976;
  const t =
    lines.tempF === null
      ? undefined
      : hours.find((h) => h.temp >= lines.tempF!);
  const w =
    lines.windKt === null
      ? undefined
      : hours.find((h) => kt(h.windMph) >= lines.windKt!);
  return {
    temp: t ? { start: t.start, value: t.temp } : null,
    wind: w ? { start: w.start, value: kt(w.windMph) } : null,
  };
}
