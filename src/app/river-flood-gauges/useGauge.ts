"use client";

import { useEffect, useState } from "react";
import type { GaugeInfo, Hydro } from "@/lib/rivers/data";

export type Flowing = {
  observed: Hydro;
  forecast: Hydro;
  units: string;
  info: GaugeInfo | null;
};

/** One gauge's record, forecast, flood impacts and crests; null while it loads. */
export function useGauge(id: string | null): Flowing | "error" | null {
  const [res, setRes] = useState<{ id: string; d: Flowing | "error" } | null>(
    null,
  );
  useEffect(() => {
    if (!id) return;
    let live = true;
    fetch(`/api/rivers/gauge?id=${id}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d: Flowing) => live && setRes({ id, d }))
      .catch(() => live && setRes({ id, d: "error" }));
    return () => {
      live = false;
    };
  }, [id]);
  return id && res?.id === id ? res.d : null;
}
