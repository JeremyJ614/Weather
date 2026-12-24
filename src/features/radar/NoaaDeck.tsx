"use client";

import { useEffect, useState } from "react";
import { Crosshair, MapPin } from "lucide-react";
import { keyAt, noaaValue, type NoaaMap } from "@/lib/radar/noaa";
import { ColorKey, type KeyPin } from "./ColorKey";
import type { NoaaFrame } from "./useNoaa";
import s from "./NoaaDeck.module.css";

/**
 * What the map is saying, in words: the strongest value anywhere right now and where it is (tap
 * to fly there), what it reads at the viewer's own place, and the color key with both on it.
 */
export function NoaaDeck({
  m,
  colors,
  now,
  place,
  onGo,
  onPins,
}: {
  m: NoaaMap;
  colors: string[];
  now: NoaaFrame | null;
  place: { label: string } | null;
  onGo: (lat: number, lon: number) => void;
  /** The live key (7.4) stands under the map and takes these pins; none: this deck draws the old one. */
  onPins?: (pins: KeyPin[]) => void;
}) {
  const floor = m.levels[0];
  const top = now?.top ?? null;
  const some = top !== null && top >= floor;
  const spot = some ? now!.at : null;
  const [where, setWhere] = useState<{ key: string; text: string } | null>(
    null,
  );
  const spotKey = spot?.join() ?? "";
  useEffect(() => {
    if (!spotKey) return;
    let on = true;
    const [lat, lon] = spotKey.split(",").map(Number);
    import("@/features/share/cast/read")
      .then((r) => r.nameSpot(lat, lon))
      .then((n) => on && setWhere({ key: spotKey, text: n.text }))
      .catch(() => {});
    return () => {
      on = false;
    };
  }, [spotKey]);
  const here = now?.here ?? null;
  const felt = here !== null && here >= floor / 2;
  const pins: KeyPin[] = [
    ...(some
      ? [
          {
            kind: "top" as const,
            at: keyAt(m.levels, top!),
            text: noaaValue(m, top!),
          },
        ]
      : []),
    ...(felt
      ? [
          {
            kind: "here" as const,
            at: keyAt(m.levels, here!),
            text: noaaValue(m, here!),
          },
        ]
      : []),
  ];
  const told = JSON.stringify(pins);
  useEffect(() => {
    onPins?.(JSON.parse(told) as KeyPin[]);
  }, [onPins, told]);
  return (
    <div className={s.deck}>
      {now && (
        <div className={s.reads}>
          {some && spot ? (
            <button
              type="button"
              className={s.read}
              onClick={() => onGo(spot[0], spot[1])}
            >
              <Crosshair aria-hidden />
              <small>{m.lead}</small>
              <b>{noaaValue(m, top!)}</b>
              <em>
                {[m.says(top!), where?.key === spotKey && where.text]
                  .filter(Boolean)
                  .join(", ")}
              </em>
            </button>
          ) : (
            <p className={s.read}>
              <Crosshair aria-hidden />
              <small>{m.lead}</small>
              <b>None</b>
              <em>Nothing on this map anywhere right now</em>
            </p>
          )}
          {place && here !== null && (
            <p className={s.read}>
              <MapPin aria-hidden />
              <small>{place.label}</small>
              <b>{felt ? noaaValue(m, here) : "None"}</b>
              <em>{felt ? m.says(here) : "Nothing here right now"}</em>
            </p>
          )}
        </div>
      )}
      {!onPins && (
        <ColorKey
          label={`${m.label} color key`}
          colors={colors}
          unit={m.unit === "/s" ? "per second" : m.unit}
          ticks={m.ticks.map((t) => ({
            at: keyAt(m.levels, t),
            text:
              m.unit === "/s"
                ? `.${String(t).padStart(3, "0")}`
                : String(t).replace(/^0\./, "."),
          }))}
          pins={pins}
        />
      )}
    </div>
  );
}
