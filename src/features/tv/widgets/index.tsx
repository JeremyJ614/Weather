"use client";

import { lazy, type ComponentType, type LazyExoticComponent } from "react";
import type { WidgetPos } from "@/lib/tv/settings";

export type WidgetDef = {
  id: string;
  name: string;
  group: string;
  /** Where it starts before the owner moves it (left/top in %, anchored to that corner). */
  pos: WidgetPos;
  on: boolean;
  heavy?: boolean;
  C: LazyExoticComponent<ComponentType>;
};

const w = (
  id: string,
  name: string,
  group: string,
  pos: WidgetPos,
  on: boolean,
  load: () => Promise<{ default: ComponentType }>,
  heavy = false,
): WidgetDef => ({ id, name, group, pos, on, heavy, C: lazy(load) });

/** Every widget that can be pinned on the TV (Admin → Weather Center TV → Widgets). */
export const WIDGETS: WidgetDef[] = [
  w(
    "sswxcon",
    "SSWXCon score",
    "Live",
    { x: 98, y: 2.5, scale: 1, slot: "tr" },
    true,
    () => import("./Badge"),
  ),
  w(
    "clock",
    "Clock and date",
    "Live",
    { x: 98, y: 97.5, scale: 1, slot: "br" },
    false,
    () => import("./Clock"),
  ),
  w(
    "city-snow",
    "City snowfall",
    "Winter Center",
    { x: 2, y: 73, scale: 1, slot: "lb" },
    false,
    () => import("./Data").then((m) => ({ default: m.Snow })),
  ),
  w(
    "sswx-trend",
    "SSWXCon trend",
    "SSWXCon",
    { x: 98, y: 27, scale: 1, slot: "rt" },
    false,
    () => import("./Data").then((m) => ({ default: m.Trend })),
  ),
  w(
    "region-outlook",
    "7-day outlook by region",
    "Weather Patterns",
    { x: 98, y: 73, scale: 1, slot: "rb" },
    false,
    () => import("./Data").then((m) => ({ default: m.Regions })),
  ),
  w(
    "earth-alerts",
    "Earth's 5 most severe events",
    "Earth Watch",
    { x: 2, y: 73, scale: 1, slot: "lb" },
    false,
    () => import("./Data").then((m) => ({ default: m.Earth })),
  ),
  w(
    "globe-pulse",
    "Spinning Planet Pulse globe",
    "Globes",
    { x: 98, y: 73, scale: 1, slot: "rb" },
    false,
    () => import("./Data").then((m) => ({ default: m.makeGlobe("pulse") })),
    true,
  ),
  w(
    "globe-jet",
    "Spinning Jet Stream globe",
    "Globes",
    { x: 98, y: 73, scale: 1, slot: "rb" },
    false,
    () => import("./Data").then((m) => ({ default: m.makeGlobe("jet") })),
    true,
  ),
  w(
    "sky-calendar",
    "Sky calendar",
    "Astronomy",
    { x: 2, y: 73, scale: 1, slot: "lb" },
    false,
    () => import("./Data").then((m) => ({ default: m.SkyCal })),
  ),
  w(
    "star-targets",
    "Tonight's sky targets",
    "Star Gazing",
    { x: 98, y: 73, scale: 1, slot: "rb" },
    false,
    () => import("./Data").then((m) => ({ default: m.Targets })),
  ),
  ...(["weather", "academy", "studio"] as const).flatMap((brand, b) =>
    [0, 1, 2].map((k) =>
      w(
        `ad-${brand}-${k + 1}`,
        `Ad: ${brand === "weather" ? "Weather Center" : brand === "academy" ? "Academy" : "Studio"} ${k + 1}`,
        "Ads",
        { x: 2, y: 97.5, scale: 1, slot: "bl" },
        false,
        () => import("./AdCard").then((m) => ({ default: m.make(b * 3 + k) })),
      ),
    ),
  ),
];

export const WIDGET_IDS = new Set(WIDGETS.map((x) => x.id));
