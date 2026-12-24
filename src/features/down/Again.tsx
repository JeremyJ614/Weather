"use client";

import { Fragment, useEffect, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { AGAIN, type Old } from "./restart";

const OldStrip = dynamic(() => import("./DownCard").then((m) => m.OldStrip), {
  ssr: false,
});

/** Around every page: starts its parts over when a "Try now" asks, without reloading anything else. */
export function Again({ children }: { children: ReactNode }) {
  const path = usePathname();
  const [n, setN] = useState(0);
  const [old, setOld] = useState<(Old & { path: string }) | null>(null);
  useEffect(() => {
    const over = (e: Event) => {
      // The page keeps its height while it fills in again, so the screen stays where it is.
      const box = document.getElementById("app-content");
      if (box) {
        box.style.minHeight = `${box.offsetHeight}px`;
        setTimeout(() => (box.style.minHeight = ""), 5000);
      }
      const o = (e as CustomEvent<Old | null>).detail;
      setOld(o && { ...o, path: location.pathname });
      setN((x) => x + 1);
    };
    addEventListener(AGAIN, over);
    return () => removeEventListener(AGAIN, over);
  }, []);
  return (
    <>
      {old?.path === path && <OldStrip {...old} />}
      <Fragment key={n}>{children}</Fragment>
    </>
  );
}
