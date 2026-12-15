"use client";

import { useSyncExternalStore } from "react";

const subscribe = (cb: () => void) => {
  window.addEventListener("popstate", cb);
  return () => window.removeEventListener("popstate", cb);
};

/**
 * One query-string value, read in the browser. Public pages are served from the CDN, so they can't
 * read `searchParams` on the server; the server snapshot is empty and the real value arrives on
 * hydration without a mismatch.
 */
export function useUrlParam(name: string): string | undefined {
  return (
    useSyncExternalStore(
      subscribe,
      () => new URLSearchParams(location.search).get(name) ?? "",
      () => "",
    ) || undefined
  );
}
