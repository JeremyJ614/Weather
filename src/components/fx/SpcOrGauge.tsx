"use client";

import type { ReactNode } from "react";
import { useLive } from "@/features/maps/warnfxStore";
import { SpcMeter } from "./SpcMeter";

/** The swinging needle meter, or the plain gauge when the owner switched the meter off. */
export function SpcOrGauge({
  risk,
  gauge,
}: {
  risk: string | null;
  gauge: ReactNode;
}) {
  const on = useLive("spcMeter");
  return on ? <SpcMeter risk={risk} /> : <>{gauge}</>;
}
