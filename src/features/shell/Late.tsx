"use client";

import { useEffect, useState } from "react";
import type { AfterProps } from "./after";

type Mod = typeof import("./after");

/**
 * The shell's second half (upgrade 8.1). Its code starts loading the moment this small file runs,
 * beside the page's own start, so the page can be used first and the menus follow a beat later.
 */
let ask: Promise<Mod> | undefined;
const load = () => (ask ??= import("./after"));
if (typeof window !== "undefined") load().catch(() => (ask = undefined));

function useAfter() {
  const [mod, setMod] = useState<Mod | null>(null);
  useEffect(() => {
    let on = true;
    // A failed load isn't caught here on purpose: the page then reloads itself once (the stale
    // script in the layout), which is what an old page after an update needs.
    void load().then((m) => on && setMod(m));
    return () => {
      on = false;
    };
  }, []);
  return mod;
}

/** Menus, the guest gate, the guide, notices and sync. */
export function Late(p: AfterProps) {
  const m = useAfter();
  return m && <m.After {...p} />;
}

/** The real sky, lit card edges and the new-badge card: they read the owner's designs, so they sit inside their provider. */
export function LateDress() {
  const m = useAfter();
  return m && <m.Dressed />;
}
