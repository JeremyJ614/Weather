"use client";

import type { ReactNode } from "react";
import { useSwitch } from "@/features/fx/deviceSwitch";
import { SpcMeter } from "./SpcMeter";

/** The swinging needle meter, or the plain gauge when this visitor switched the meter off. */
export function SpcOrGauge({
  risk,
  gauge,
}: {
  risk: string | null;
  gauge: ReactNode;
}) {
  const on = useSwitch("spcMeter");
  return on ? <SpcMeter risk={risk} /> : <>{gauge}</>;
}
