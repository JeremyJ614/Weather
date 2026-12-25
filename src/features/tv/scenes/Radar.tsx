"use client";

import { useState } from "react";
import { PRODUCTS, resilientTileUrl } from "@/lib/radar/products";
import { CONUS, useMapScene, useScene } from "../core";
import t from "../Tv.module.css";
import s from "./Scenes.module.css";

const STEPS = [
  "-m50m",
  "-m45m",
  "-m40m",
  "-m35m",
  "-m30m",
  "-m25m",
  "-m20m",
  "-m15m",
  "-m10m",
  "-m05m",
  "",
];

/** National radar: an 11-frame NEXRAD loop on the 3D gold map with a slow push in. */
export default function Radar() {
  const ctx = useScene();
  const [k, setK] = useState(STEPS.length - 1);
  const p = PRODUCTS.find((x) => x.id === "n0q") ?? PRODUCTS[0];
  const steps =
    ctx.tier === "low"
      ? STEPS.filter((_, i) => i % 2 === 0 || i === STEPS.length - 1)
      : STEPS;

  useMapScene((kit) => {
    const bust = Math.floor(Date.now() / 300_000);
    steps.forEach((f, i) => {
      kit.src(`tvr-${i}`, {
        type: "raster",
        tiles: [resilientTileUrl(p, bust, f)],
        tileSize: 256,
      });
      kit.layer({
        id: `tvr-${i}`,
        type: "raster",
        source: `tvr-${i}`,
        paint: {
          "raster-opacity": i === steps.length - 1 ? 0.92 : 0,
          "raster-fade-duration": 0,
        },
      });
    });
    const us = kit.fit(CONUS, { bottom: 0.2 });
    kit.shot(us, {
      ...us,
      // A tall frame has no room at the sides to push in: the coasts would leave it.
      zoom: us.zoom + (innerHeight > innerWidth * 1.5 ? 0 : 0.3),
      pitch: ctx.tier === "high" ? 32 : 18,
      bearing: -6,
    });
    ctx.done();
    let i = 0;
    const timer = setInterval(() => {
      i = (i + 1) % (steps.length + 3); // hold on the newest frame a moment
      const on = Math.min(i, steps.length - 1);
      steps.forEach((_, j) =>
        kit.m.setPaintProperty(
          `tvr-${j}`,
          "raster-opacity",
          j === on ? 0.92 : 0,
        ),
      );
      setK(on);
    }, 420);
    return () => clearInterval(timer);
  });

  const label =
    k === steps.length - 1
      ? "NOW"
      : `${(steps.length - 1 - k) * (STEPS.length === steps.length ? 5 : 10)} MIN AGO`;
  return (
    <div className={`${t.card} ${s.legend}`}>
      <div className={t.cardHead}>Base reflectivity</div>
      <div className={s.ramp}>
        {p.legend.map((x) => (
          <div key={x.label}>
            <i style={{ ["--c" as string]: x.color }} />
            <span>{x.label}</span>
          </div>
        ))}
      </div>
      <div className={s.frames}>
        {steps.map((_, i) => (
          <i key={i} data-on={i <= k ? "" : undefined} />
        ))}
        <b>{label}</b>
      </div>
    </div>
  );
}
