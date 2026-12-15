"use client";

import { useEffect, useRef } from "react";

/**
 * Run `fn` every `ms` while the page is on screen (W5-30).
 *
 * A tab in the background has nobody to read what it fetches, so it neither fetches nor ticks.
 * When the page comes back it runs `fn` at once if a full period has passed, then carries on, so
 * what is on screen is never older than one period after the person returns. `immediate` (the
 * default) also runs `fn` now. Returns the function that stops it.
 */
export function pollWhileVisible(
  fn: () => void,
  ms: number,
  { immediate = true }: { immediate?: boolean } = {},
): () => void {
  let timer: ReturnType<typeof setInterval> | undefined;
  let last = 0;
  const run = () => {
    last = Date.now();
    fn();
  };
  const stop = () => {
    if (timer !== undefined) clearInterval(timer);
    timer = undefined;
  };
  const start = () => {
    if (timer === undefined) timer = setInterval(run, ms);
  };
  const shown = () => document.visibilityState !== "hidden";
  const onChange = () => {
    if (!shown()) return stop();
    if (Date.now() - last >= ms) run();
    start();
  };
  if (shown()) {
    if (immediate) run();
    else last = Date.now();
    start();
  }
  document.addEventListener("visibilitychange", onChange);
  return () => {
    stop();
    document.removeEventListener("visibilitychange", onChange);
  };
}

/** The same as a hook; `ms` of null (or 0) turns it off. The latest `fn` is always the one called. */
export function usePollWhileVisible(
  fn: () => void,
  ms: number | null,
  opts?: { immediate?: boolean },
) {
  const latest = useRef(fn);
  useEffect(() => {
    latest.current = fn;
  });
  const immediate = opts?.immediate ?? true;
  useEffect(() => {
    if (!ms) return;
    return pollWhileVisible(() => latest.current(), ms, { immediate });
  }, [ms, immediate]);
}
