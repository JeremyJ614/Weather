"use client";

import dynamic from "next/dynamic";

/** The loop builder loads after the scan form (the page's JavaScript budget). */
export const LazyLoopBuilder = dynamic(
  () => import("./LoopBuilder").then((m) => m.LoopBuilder),
  {
    loading: () => (
      <div className="h-64 animate-pulse rounded-2xl" aria-hidden />
    ),
  },
);
