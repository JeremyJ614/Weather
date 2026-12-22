"use client";

import { useEffect, useState, type ComponentType } from "react";
import type { LiveCopy } from "@/lib/pages/copy";
import s from "./Live.module.css";

type State = "ok" | "updating" | "late";
/** A copy younger than this isn't worth announcing: its numbers barely moved. */
const OLD_MS = 30 * 60_000;
/** Seconds before asking again after a failure: most are a source's passing hiccup. */
const AGAIN = [4, 12, 30];

/**
 * The newest numbers for a page (lib/pages/live): the copy it came with first, then the feed's as
 * soon as it answers, and again when someone returns to the tab later.
 */
export function useLive<T>(copy: LiveCopy<T>) {
  const { url, ttl, at } = copy;
  const [got, setGot] = useState<{ at: number; data: T; from: string } | null>(
    null,
  );
  const [state, setState] = useState<State>("ok");
  useEffect(() => {
    let live = true;
    let last = at;
    let busy = false;
    let failed = 0;
    let again: ReturnType<typeof setTimeout> | undefined;
    const pull = () => {
      if (
        busy ||
        document.visibilityState !== "visible" ||
        Date.now() - last < ttl * 1000
      )
        return;
      busy = true;
      clearTimeout(again);
      // Usually it answers before anyone could read a word about it.
      const slow = setTimeout(
        () => live && Date.now() - last > OLD_MS && setState("updating"),
        350,
      );
      fetch(url)
        .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
        .then((d: { at: number; data: T }) => {
          last = Date.now();
          failed = 0;
          if (!live) return;
          setGot({ ...d, from: url });
          setState("ok");
        })
        .catch(() => {
          if (!live) return;
          if (failed < AGAIN.length) {
            again = setTimeout(pull, AGAIN[failed++] * 1000);
            // With nothing on screen yet, the first retry is worth a few more seconds of waiting.
            if (failed === 1) return;
          }
          setState(Date.now() - last > OLD_MS ? "late" : "ok");
        })
        .finally(() => {
          busy = false;
          clearTimeout(slow);
        });
    };
    pull();
    document.addEventListener("visibilitychange", pull);
    return () => {
      live = false;
      clearTimeout(again);
      document.removeEventListener("visibilitychange", pull);
    };
  }, [url, ttl, at]);
  const newest =
    got && got.at >= at ? got : { at, data: copy.data, from: null };
  return { ...newest, state };
}

const clock = (t: number) =>
  new Date(t).toLocaleString("en-US", {
    weekday: "short",
    hour: "numeric",
    minute: "2-digit",
  });

/** Says so when what is on screen is old: while newer numbers load, or because they won't. */
export function LivePill({ state, at }: { state: State; at: number }) {
  if (state === "ok" || !at) return null;
  return (
    <p
      role="status"
      className={state === "late" ? `${s.pill} ${s.late}` : s.pill}
    >
      <i aria-hidden />
      {state === "late"
        ? `From ${clock(at)}. Newer numbers aren't loading right now.`
        : "Updating to now…"}
    </p>
  );
}

/**
 * A page's view, fed by its live copy. `source` names whoever the numbers come from, for the rare
 * time there is neither a copy nor an answer.
 */
export function withLive<P extends object>(
  View: ComponentType<P>,
  source: string,
) {
  return function Live<K extends keyof P>({
    copy,
    ...rest
  }: { copy: LiveCopy<Pick<P, K>> } & Omit<P, K>) {
    const { data, at, state } = useLive(copy);
    if (!data)
      return state === "late" ? (
        <p className="text-muted">
          {source} isn&apos;t answering right now. Try again in a few minutes.
        </p>
      ) : (
        <div
          role="status"
          aria-label="Loading"
          className="h-96 animate-pulse rounded-2xl border border-line bg-surface"
        />
      );
    return (
      <>
        <LivePill state={state} at={at} />
        <View {...(rest as unknown as P)} {...data} />
      </>
    );
  };
}
