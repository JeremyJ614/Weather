"use client";

import * as React from "react";
import { useRef } from "react";
import { useFrontsOff } from "./fronts";

// React's <ViewTransition> ships in the React build Next.js uses for the App Router; plain
// React (tests) doesn't have it yet, so the shell then renders the page area as it always did.
const VT = (React as { ViewTransition?: typeof React.ViewTransition })
  .ViewTransition;

/** The sweep takes this long; the CSS in globals.css (`.front`) uses the same number. */
export const FRONT_MS = 620;

/**
 * The page area, and the weather front that sweeps across it when you move between pages (W6-11):
 * the new page is revealed behind a slanted edge while a cold front line, with its blue triangles,
 * rides the edge. The owner can switch it off for everyone (Admin, Map & data colors) and a visitor
 * can switch it off on their device (Settings); Reduce Motion and low power phones never play it,
 * and a browser without view transitions changes pages as before.
 */
export function FrontShell({
  site,
  children,
}: {
  /** The owner's site wide switch. */
  site: boolean;
  children: React.ReactNode;
}) {
  const off = useFrontsOff();
  const line = useRef<HTMLDivElement>(null);
  const on = site && !off;
  const play = () => {
    const el = line.current;
    if (!el || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    if (document.documentElement.dataset.tier === "low") return;
    el.animate(
      [
        { transform: "translateX(-5.5vh) skewX(-6deg)", opacity: 1 },
        {
          transform: "translateX(calc(100vw + 5.5vh)) skewX(-6deg)",
          opacity: 1,
        },
      ],
      { duration: FRONT_MS, easing: "cubic-bezier(0.45, 0, 0.2, 1)" },
    );
  };
  const page = (
    <div id="app-content" className="pt-16">
      {children}
    </div>
  );
  return (
    <>
      {VT ? (
        <VT
          name="app-page"
          default="none"
          update={on ? "front" : "none"}
          onUpdate={on ? () => play() : undefined}
        >
          {page}
        </VT>
      ) : (
        page
      )}
      <div ref={line} className="front-line" aria-hidden />
    </>
  );
}
