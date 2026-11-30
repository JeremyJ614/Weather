"use client";

import dynamic from "next/dynamic";

/** Client wrapper: the globe (three.js) loads only in the browser. */
export const GlobeView = dynamic(() => import("./Globe").then((m) => m.Globe), {
  ssr: false,
  loading: () => (
    <div className="h-[26rem] rounded-2xl border border-line bg-[#06070b]" />
  ),
});
