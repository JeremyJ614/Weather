"use client";

import dynamic from "next/dynamic";

/** Share and Download under a map or a chart: their code comes after the page, their place is kept. */
export const CardButtons = dynamic(
  () => import("./CardButtons").then((m) => m.CardButtons),
  { ssr: false, loading: () => <div className="min-h-11" aria-hidden /> },
);
