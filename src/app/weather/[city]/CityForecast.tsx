"use client";

import { useMemo } from "react";
import { useDesign } from "@/features/designs/Designs";
import { InkIcon } from "@/features/weather/WxIcon";
import { kindFor } from "@/features/weather/kinds";
import { useWeather } from "@/features/weather/useWeather";
import type { Period } from "@/lib/weather/types";
import s from "../Weather.module.css";

type Props = { lat: number; lon: number; first: Period[] };

/** The next four periods: the ones the page was made with, then the newest straight from NWS. */
function usePeriods({ lat, lon, first }: Props) {
  const place = useMemo(() => ({ lat, lon }), [lat, lon]);
  const { data, loading } = useWeather(place);
  const list = data?.daily.slice(0, 4) ?? first;
  return { list, loading };
}

/** "Tonight: partly cloudy, low 41°F." */
export function CityNow(p: Props) {
  const now = usePeriods(p).list[0];
  return now
    ? `${now.name}: ${now.short.toLowerCase()}, ${now.isDay ? "high" : "low"} ${now.temp}°F.`
    : "The forecast is loading from the National Weather Service.";
}

export function CityForecast(p: Props) {
  const { list, loading } = usePeriods(p);
  const ink = useDesign("weather-icons") !== "classic";
  if (!list.length)
    return (
      <p className={s.muted} role="status">
        {loading
          ? "Asking the National Weather Service…"
          : "The National Weather Service forecast didn't answer just now."}
      </p>
    );
  return (
    <>
      <ol className={s.periods}>
        {list.map((x) => (
          <li key={x.start}>
            <b>{x.name}</b>
            <span className={s.temp}>{x.temp}°</span>
            {ink && (
              <InkIcon kind={kindFor(x.short, x.isDay)} className={s.pInk} />
            )}
            <small>{x.short}</small>
            {x.pop ? <em>{x.pop}% rain</em> : null}
          </li>
        ))}
      </ol>
      <p className={s.detail}>{list[0].detail}</p>
    </>
  );
}
