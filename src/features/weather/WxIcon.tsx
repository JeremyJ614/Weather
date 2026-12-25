"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef } from "react";
import { useDesign } from "@/features/designs/Designs";
import { kindFor, type Kind } from "./kinds";

const Lines = dynamic(
  () => import("./WeatherIcon").then((m) => m.WeatherIcon),
  { ssr: false },
);

/** One hand-drawn icon. Its box is here at once; the drawing arrives when it is needed. */
export function InkIcon({
  kind,
  className,
}: {
  kind: Kind;
  className?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = ref.current;
    let on = true;
    let stop = () => {};
    void import("./ink/live")
      .then((m) => {
        if (on && el) stop = m.live(el, kind);
      })
      .catch(() => {});
    return () => {
      on = false;
      stop();
    };
  }, [kind]);
  return (
    <canvas ref={ref} className={className} aria-hidden data-kind={kind} />
  );
}

/**
 * The picture for a forecast's wording, in the icon set picked in Admin → Designs: the hand-drawn
 * one, or the animated line set it replaced.
 */
export function WxIcon({
  short,
  isDay,
  className,
  ink = className,
}: {
  short: string;
  isDay: boolean;
  /** For the line set. */
  className?: string;
  /** For the hand-drawn set, which earns more room. */
  ink?: string;
}) {
  return useDesign("weather-icons") === "classic" ? (
    <Lines short={short} isDay={isDay} className={className} />
  ) : (
    <InkIcon kind={kindFor(short, isDay)} className={ink} />
  );
}
