"use client";

import { useEffect, useState } from "react";
import type { Colors } from "./pick";
import { inColors } from "@/lib/colors/cv";

// The owner's colors (Map & data colors), fetched once per visit for parts of a page that
// aren't handed them by the server.
let shared: Promise<Colors> | null = null;
const load = () =>
  (shared ??= fetch(inColors("/api/tv/colors"))
    .then((r) => (r.ok ? r.json() : {}))
    .catch(() => ({}))) as Promise<Colors>;

export function useOwnColors(given?: Colors): Colors | undefined {
  const [got, setGot] = useState<Colors | undefined>(undefined);
  useEffect(() => {
    if (given) return;
    let on = true;
    void load().then((c) => on && setGot(c));
    return () => {
      on = false;
    };
  }, [given]);
  return given ?? got;
}
