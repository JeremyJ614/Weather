"use client";

import { useEffect, useRef, useState } from "react";
import { latest, dataFetch } from "@/lib/data/branch";

/**
 * The globes (docs/13 §5): Planet Pulse (live hazards), Jet Stream (GFS winds at four levels),
 * Map Globe and Merged. three.js engine ported from the #43 prototype (./engine.js).
 */
export type GlobeId = "pulse" | "jet" | "map" | "merge";
export type Look = "dots" | "map" | "merge";
type Api = { dispose: () => void };
type Hazard = { k: string; n: string; src: string; mag?: number; lvl?: string };

const LEVELS = [
  ["jet", "250 mb (jet)"],
  ["mid", "500 mb"],
  ["low", "850 mb"],
  ["sfc", "Surface"],
] as const;

const b64 = (s: string) =>
  Uint8Array.from(atob(s), (c) => c.charCodeAt(0)).buffer;
let assets: Promise<{ dots: ArrayBuffer; mapinfo: unknown }> | null = null;

export function Globe({
  globe,
  look = "dots",
  pulse = {},
  className = "h-[26rem]",
}: {
  globe: GlobeId;
  look?: Look;
  /** Pulse colors by hazard code (Admin → Map & data colors). */
  pulse?: Record<string, string>;
  className?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [level, setLevel] = useState<(typeof LEVELS)[number][0]>("jet");
  const [msg, setMsg] = useState("");
  const [picked, setPicked] = useState<Hazard | null>(null);
  const pulseKey = JSON.stringify(pulse);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let api: Api | null = null;
    let gone = false;
    (async () => {
      assets ??= Promise.all([
        fetch("/globe/land_dots.json").then((r) => r.json()),
        fetch("/globe/mapinfo.json").then((r) => r.json()),
      ]).then(([d, mapinfo]) => ({ dots: b64(d.b64), mapinfo }));
      const concept =
        globe === "pulse" ? "pulse" : globe === "jet" ? "jet" : "none";
      const [THREE, { createGlobe }, a, data, winds] = await Promise.all([
        import("three"),
        import("./engine"),
        assets,
        concept === "pulse"
          ? fetch("/api/globe/hazards").then((r) => r.json())
          : Promise.resolve({ hazards: [] }),
        concept === "jet"
          ? latest().then((l) =>
              l?.globe
                ? dataFetch(l, "globe/winds.json").then((r) => r.json())
                : null,
            )
          : Promise.resolve(null),
      ]);
      if (gone) return;
      if (concept === "jet" && !winds) {
        setMsg(
          "Wind data isn't published yet; the jet stream appears after the next GFS build.",
        );
      }
      const look2 =
        globe === "map" ? "map" : globe === "merge" ? "merge" : look;
      api = createGlobe(THREE, el, {
        look: look2,
        concept: concept === "jet" && !winds ? "none" : concept,
        data,
        dots: a.dots,
        mapinfo: a.mapinfo,
        winds,
        level,
        haz: JSON.parse(pulseKey),
        texture: "/globe/world_vip.webp",
        accent:
          getComputedStyle(document.documentElement)
            .getPropertyValue("--accent")
            .trim() || "#d9b76f",
        lat: 33,
        lon: -94,
        dist: look2 === "dots" ? 4.4 : 3.5,
        onPick: (h: Hazard) => setPicked(h),
      }) as unknown as Api;
    })().catch(
      () => !gone && setMsg("The globe couldn't load on this device."),
    );
    return () => {
      gone = true;
      api?.dispose();
    };
  }, [globe, look, level, pulseKey]);

  return (
    <div className="grid gap-2">
      <div
        ref={box}
        className={`relative touch-none overflow-hidden rounded-2xl border border-line bg-[#06070b] ${className}`}
        aria-label="Globe: drag to turn, pinch to zoom"
      />
      {globe === "jet" && (
        <div
          className="flex gap-1.5 overflow-x-auto"
          role="group"
          aria-label="Wind level"
        >
          {LEVELS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={id === level}
              onClick={() => setLevel(id)}
              className="min-h-9 flex-none rounded-full border border-line px-3 text-xs font-bold aria-pressed:border-[var(--lit-line)] aria-pressed:text-accent"
            >
              {label}
            </button>
          ))}
        </div>
      )}
      {picked && (
        <p className="text-sm">
          <b className="text-accent">{picked.n}</b>
          {picked.mag ? ` · M${picked.mag}` : ""}
          {picked.lvl ? ` · ${picked.lvl} alert` : ""} · {picked.src}
        </p>
      )}
      {msg && <p className="text-xs text-muted">{msg}</p>}
    </div>
  );
}
