"use client";

import { useState } from "react";
import { Chip } from "@/components/ui/Chip";
import { WeatherIcon } from "@/features/weather/WeatherIcon";
import { InkIcon } from "@/features/weather/WxIcon";
import { KINDS, type Kind } from "@/features/weather/kinds";
import s from "./Designs.module.css";

/** NWS wording that brings up each condition, for the line set. */
const words = (k: Kind) =>
  k
    .replace(/-(day|night)$/, "")
    .replace("clear", "sunny")
    .replace("tstorm", "thunderstorms")
    .replace("mix", "wintry mix")
    .replaceAll("-", " ");

/** Both icon sets, moving, side by side with their names. */
export function IconGallery() {
  const [set, setSet] = useState<"ink" | "lines">("ink");
  return (
    <div className={s.gallery}>
      <div className="flex flex-wrap gap-2">
        <Chip
          type="button"
          pressed={set === "ink"}
          onClick={() => setSet("ink")}
        >
          Living ink, all {KINDS.length}
        </Chip>
        <Chip
          type="button"
          pressed={set === "lines"}
          onClick={() => setSet("lines")}
        >
          Animated lines
        </Chip>
      </div>
      <ul>
        {KINDS.map((k) => (
          <li key={k}>
            {set === "ink" ? (
              <InkIcon kind={k} />
            ) : (
              <WeatherIcon
                short={words(k)}
                isDay={!k.endsWith("night") && k !== "mostly-clear"}
              />
            )}
            {k.replaceAll("-", " ")}
          </li>
        ))}
      </ul>
    </div>
  );
}
