"use client";

import { usePlaces } from "@/features/location/usePlaces";
import { useWeather } from "@/features/weather/useWeather";
import type { Colors } from "@/lib/colors/pick";
import { StormDial } from "./dial/StormDial";
import { RidgeWeek } from "./ridge/RidgeWeek";
import { WindTable } from "./table/WindTable";

/** The living pieces for the owner's own place, in the colors being edited (admin). */
export function LivingPreview({ colors }: { colors: Colors }) {
  const { active } = usePlaces();
  const { data: w } = useWeather(active);
  if (!active)
    return <p className="text-sm text-muted">Set a place to see these.</p>;
  if (!w) return <p className="text-sm text-muted">Getting your forecast…</p>;
  const at = { lat: active.lat, lon: active.lon, tz: w.place.timeZone };
  return (
    <div className="grid gap-8">
      <StormDial hours={w.week ?? w.hourly} {...at} colors={colors} />
      <RidgeWeek hours={w.week ?? w.hourly} tz={at.tz} colors={colors} />
      <WindTable
        hours={w.hourly}
        {...at}
        label={active.label}
        colors={colors}
      />
    </div>
  );
}
