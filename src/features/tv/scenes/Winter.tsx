"use client";

import { useEffect, useState } from "react";
import { CONUS, useMapScene, useScene } from "../core";
import { LegendCard } from "./kit";
import sc from "./Scenes.module.css";

// WPC's declared WSSI image extent, and the box the snow analysis is requested for (lib/winter/data.ts).
const WSSI_BOUNDS: [number, number, number, number] = [
  -125.811668332, 24.714103649, -64.964629385, 57.560767331,
];
const SNOW_BOUNDS: [number, number, number, number] = [-125.5, 23.5, -66, 50.5];
const corners = ([w, s, e, n]: [number, number, number, number]) => [
  [w, n],
  [e, n],
  [e, s],
  [w, s],
];

const LEGEND = {
  "wssi-overall": [
    { label: "Limited impacts", color: "#c3e6f5" },
    { label: "Minor impacts", color: "#ffe066" },
    { label: "Moderate impacts", color: "#ff9a3d" },
    { label: "Major impacts", color: "#ff3b30" },
    { label: "Extreme impacts", color: "#c23bff" },
  ],
  "snow-depth": [
    { label: "A dusting to 2 in", color: "#b8d4f0" },
    { label: "2 to 6 in", color: "#6aa8e8" },
    { label: "6 to 12 in", color: "#3f6fd6" },
    { label: "1 to 2 ft", color: "#8a5bd6" },
    { label: "Over 2 ft", color: "#e8e3ff" },
  ],
};

/** Winter Center: the WSSI storm impact forecast, or snow on the ground now (NOHRSC). */
export default function Winter() {
  const ctx = useScene();
  const id = ctx.opt.id === "snow-depth" ? "snow-depth" : "wssi-overall";
  const url = `/api/winter/img?id=${id}`;
  const bounds = id === "snow-depth" ? SNOW_BOUNDS : WSSI_BOUNDS;
  const [state, setState] = useState<"loading" | "ok" | "empty" | "error">(
    "loading",
  );

  // Load the picture first so an empty or failed one says so instead of showing a bare map.
  useEffect(() => {
    let on = true;
    const img = new Image();
    img.onload = () => {
      if (!on) return;
      try {
        const c = document.createElement("canvas");
        c.width = 160;
        c.height = 100;
        const g = c.getContext("2d")!;
        g.drawImage(img, 0, 0, 160, 100);
        const d = g.getImageData(0, 0, 160, 100).data;
        let n = 0;
        for (let i = 3; i < d.length; i += 4) if (d[i] > 40) n++;
        setState(n > 8 ? "ok" : "empty");
      } catch {
        setState("ok");
      }
    };
    img.onerror = () => on && setState("error");
    img.src = url;
    return () => {
      on = false;
    };
  }, [url]);

  useMapScene(
    (kit) => {
      if (state === "loading") return;
      if (state === "ok") {
        kit.src("tvwi", { type: "image", url, coordinates: corners(bounds) });
        kit.layer({
          id: "tvwi",
          type: "raster",
          source: "tvwi",
          paint: { "raster-opacity": 0.88, "raster-fade-duration": 0 },
        });
      }
      const us = kit.fit(
        CONUS,
        ctx.portrait ? { bottom: 0.32 } : { right: 0.3 },
      );
      kit.shot(us, {
        ...us,
        zoom: us.zoom + 0.3,
        pitch: ctx.tier === "high" ? 38 : 20,
        bearing: -6,
      });
      ctx.done();
    },
    [state],
  );

  return (
    <>
      {state === "empty" && (
        <p className={sc.note}>
          {id === "snow-depth"
            ? "Little snow on the ground"
            : "No winter storm impacts expected"}
          <small>
            {id === "snow-depth"
              ? "The lower 48 is mostly bare right now."
              : "WPC's impact index shows nothing in the next three days."}
          </small>
        </p>
      )}
      {state === "error" && (
        <p className={sc.note}>This map isn&apos;t answering right now</p>
      )}
      <LegendCard
        title={
          id === "snow-depth"
            ? "Snow depth now (NOHRSC)"
            : "Winter Storm Severity Index"
        }
        items={LEGEND[id]}
      />
    </>
  );
}
