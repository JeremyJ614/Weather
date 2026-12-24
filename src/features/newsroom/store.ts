"use client";

import { useSyncExternalStore } from "react";
import { EMPTY, readShow, type Item, type Show } from "@/lib/newsroom/show";
import type { Engine, Made } from "./engine";
import type { Opts } from "./boards";
import type { Tape } from "./tape";

/** The show being built and the ones kept, on this device only. */
const KEY = "sswx-newsroom";
const KEPT = "sswx-newsroom-kept";
let show: Show = EMPTY;
let kept: Show[] = [];
let read = false;
let later = 0;
const ears = new Set<() => void>();
const subscribe = (f: () => void) => {
  ears.add(f);
  return () => void ears.delete(f);
};
function open() {
  if (read) return;
  read = true;
  try {
    show = readShow(localStorage.getItem(KEY)) ?? EMPTY;
    kept = (
      JSON.parse(localStorage.getItem(KEPT) ?? "[]") as unknown[]
    ).flatMap((x) => readShow(JSON.stringify(x)) ?? []);
  } catch {
    // Storage is off: the show lasts as long as the page.
  }
}
const now = () => {
  open();
  return show;
};
const nowKept = () => {
  open();
  return kept;
};
const NONE: Show[] = [];
export const useShow = () => useSyncExternalStore(subscribe, now, () => EMPTY);
export const useKept = () =>
  useSyncExternalStore(subscribe, nowKept, () => NONE);
const write = (key: string, v: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    // Full or off: the page still has it.
  }
};
export function change(next: Partial<Show> | ((s: Show) => Partial<Show>)) {
  const s = now();
  show = { ...s, ...(typeof next === "function" ? next(s) : next) };
  ears.forEach((f) => f());
  clearTimeout(later);
  later = window.setTimeout(() => write(KEY, show), 400);
}
export const edit = (key: string, patch: Partial<Item>) =>
  change((s) => ({
    items: s.items.map((i) => (i.key === key ? { ...i, ...patch } : i)),
  }));
/** Keeps the show under its name; one with the same name is replaced. */
export function keep(name: string) {
  const s = { ...now(), name };
  kept = [s, ...nowKept().filter((k) => k.name !== name)].slice(0, 12);
  write(KEPT, kept);
  change({ name });
}
export function forget(name: string) {
  kept = nowKept().filter((k) => k.name !== name);
  write(KEPT, kept);
  ears.forEach((f) => f());
}

const IDLE: Made = { state: "idle", words: "" };
const quiet = () => () => {};
/** One board's answer, and only that: nothing redraws for another board's news. */
export const useMade = (e: Engine | null, board: string, opt: Opts) =>
  useSyncExternalStore(
    e?.listen ?? quiet,
    () => e?.get(board, opt) ?? IDLE,
    () => IDLE,
  );
/** Changes when any board is made, or can't be. */
export const useFacts = (e: Engine | null) =>
  useSyncExternalStore(
    e?.listen ?? quiet,
    () => e?.facts ?? 0,
    () => 0,
  );
export const usePlaying = (t: Tape) =>
  useSyncExternalStore(
    t.listen,
    () => t.playing,
    () => false,
  );
