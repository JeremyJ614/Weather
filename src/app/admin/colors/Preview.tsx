"use client";

import {
  useDeferredValue,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import dynamic from "next/dynamic";
import type { Group } from "@/lib/colors/registry";
import { Board, keysFor } from "./Board";
import { sampleFor, samplesFor, todayFor, type Sample } from "./samples";

/** Groups previewed by the real page components (Widgets.tsx), loaded when opened. */
const WIDGET_IDS = new Set([
  "ingredients",
  "timing",
  "sswxcon",
  "chase",
  "runs",
  "soundings",
  "aurora",
  "kp",
  "badges",
  "noaa",
  "storms",
  "rotation",
  "weatherdle",
  "extremes",
  "replay-radar",
  "replay-velocity",
  "replay-cc",
  "sevenday-rain",
  "sevenday-snow",
  "map-vip",
  "map-sat",
  "map-dots",
  "map-lights",
  "map-goes",
  "map-gray",
  "map-earth",
  "map-paper",
  "map-titan",
  "map-golden",
  "map-slate",
  "map-glass",
  "newsroom-storm",
  "newsroom-titanium",
  "newsroom-daybreak",
  "living",
]);
const WidgetPreview = dynamic(() =>
  import("./Widgets").then((m) => m.WidgetPreview),
);

/** The page each group's colors are drawn on: its preview sits on that page's own basemap. */
const PAGE: Record<string, string> = {
  prob: "spc-probability",
  ef: "severe-weather-history",
  qpf: "flooding-outlook",
  ero: "flooding-outlook",
  cpc: "hazards-droughts",
  drought: "hazards-droughts",
  usdm: "hazards-droughts",
  hazards: "hazards-droughts",
  outage: "hazards-droughts:outages",
  warnings: "warnings-reports",
  warntags: "warnings-reports",
  reports: "warnings-reports",
  tropical: "tropical-outlook",
  "trop-globe": "tropical-outlook",
  fire: "fire-weather",
  winter: "winter-center",
  climo: "climatology",
  lightning: "lightning-monitoring",
  sky: "star-gazing",
  gauges: "river-flood-gauges",
  shelters: "disaster-response",
  replay: "chasing-log",
  "tv-video-chase": "storm-chasing-outlook",
};
export const pageOf = (id: string) =>
  id.startsWith("spc-")
    ? "spc-probability"
    : id.startsWith("engine-")
      ? "extras"
      : (PAGE[id] ?? "home");

type Tab = { label: string; load: () => Promise<Sample> };
/** A group's maps: its example days, then today's. */
function mapsOf(group: Group, saved: Record<string, string>): Tab[] {
  const single = sampleFor(group.id);
  return [
    ...(samplesFor(group.id) ??
      (single ? [{ label: "Example day", load: single }] : [])),
    ...todayFor(group, saved),
  ];
}

/** Whether a group has any preview under its colors. */
export const hasPreview = (group: Group) =>
  WIDGET_IDS.has(group.id) || mapsOf(group, {}).length > 0;

type Props = {
  group: Group;
  vals: Record<string, string>;
  saved: Record<string, string>;
};

const HEX = /^#[0-9a-f]{6}$/i;
const chip =
  "min-h-9 rounded-full border border-line px-3.5 text-xs font-semibold aria-pressed:border-[var(--lit-line)] aria-pressed:bg-[var(--lit)] aria-pressed:text-accent";

/**
 * The preview under a color group: a fixed example day that shows every color in the group
 * when there is one, and today's live map, both on the basemap that page is set to.
 */
export function Preview({ group, vals, saved }: Props) {
  const [which, setWhich] = useState(0);
  // Dragging in the color picker stays smooth: the map repaints when there is time.
  const now = useDeferredValue(vals);
  // Every key in the group, as edited (a half-typed hex falls back to saved, then default).
  const colors = Object.fromEntries(
    group.entries.map((e) => {
      const v = now[e.key] ?? "";
      return [e.key, HEX.test(v) ? v : (saved[e.key] ?? e.def)];
    }),
  );
  if (!hasPreview(group))
    return (
      <p className="text-sm text-muted">
        The strip above shows every color as you edit it.
      </p>
    );
  if (WIDGET_IDS.has(group.id))
    return <WidgetPreview id={group.id} colors={colors} />;
  const maps = mapsOf(group, saved);
  const at = Math.min(which, maps.length - 1);
  return (
    <div className="grid gap-2">
      {maps.length > 1 && (
        <div className="flex flex-wrap gap-2">
          {maps.map((m, i) => (
            <button
              key={m.label}
              type="button"
              aria-pressed={at === i}
              onClick={() => setWhich(i)}
              className={chip}
            >
              {m.label}
            </button>
          ))}
        </div>
      )}
      <Near>
        <MapPreview
          // Asked again after a save: the live maps come in the saved colors.
          key={`${maps[at].label}${JSON.stringify(saved)}`}
          group={group}
          colors={colors}
          load={maps[at].load}
        />
      </Near>
    </div>
  );
}

/** Its map is there only near the screen: a phone can hold just a few real maps at once. */
function Near({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  const [h, setH] = useState(400);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting && el.offsetHeight) setH(el.offsetHeight);
        setNear(e.isIntersecting);
      },
      { rootMargin: "500px 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div ref={box} style={near ? undefined : { minHeight: h }}>
      {near && children}
    </div>
  );
}

function MapPreview({
  group,
  colors,
  load,
}: {
  group: Group;
  colors: Record<string, string>;
  load: () => Promise<Sample>;
}) {
  const [got, setGot] = useState<Sample | "error" | null>(null);
  const first = useRef(load);
  useEffect(() => {
    let on = true;
    first
      .current()
      .then((x) => on && setGot(x))
      .catch(() => on && setGot("error"));
    return () => {
      on = false;
    };
  }, []);
  const scene = got && got !== "error" ? got : null;
  const drawn =
    scene && scene.under.length + scene.over.length + scene.dots.length > 0;
  return (
    <Board
      page={pageOf(group.id)}
      scene={scene && { ...scene, head: scene.head || group.label }}
      keys={keysFor(group, scene, colors)}
      color={(k) => colors[k] ?? (HEX.test(k) ? k : "#888888")}
      status={
        !got ? "loading" : got === "error" ? "error" : drawn ? "ready" : "empty"
      }
    />
  );
}
