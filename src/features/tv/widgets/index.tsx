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
    { x: 98, y: 3, scale: 1 },
    true,
    () => import("./Badge"),
  ),
  w(
    "clock",
    "Clock and date",
    "Live",
    { x: 98, y: 97, scale: 1 },
    false,
    () => import("./Clock"),
  ),
];

export const WIDGET_IDS = new Set(WIDGETS.map((x) => x.id));
