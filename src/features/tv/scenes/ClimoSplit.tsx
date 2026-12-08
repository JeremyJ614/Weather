"use client";

import { useEffect } from "react";
import { EF_COLORS } from "@/lib/colors/ef";
import { project } from "@/lib/map/usAlbers";
import { tvc } from "@/lib/tv/colors";
import { useColors, useFeed, useScene } from "../core";
import { AlbersPanel } from "./Albers";
import s from "./Albers.module.css";

export type Grid = {
  first: number;
  last: number;
  lat0: number;
  lon0: number;
  step: number;
  w: number;
  h: number;
  x10: number[];
};
const EF = ["EF0", "EF1", "EF2", "EF3", "EF4", "EF5"];
/** Flashes per km² a year where each color starts (colors: Admin → Weather Center TV → Colors). */
export const STEPS = [0.5, 2, 5, 10, 20, 35, 50];
export type Track = [number, number, number, number, number];

/** Strong tornado tracks on the Albers canvas; `boost` thickens the lines for a bigger picture. */
export function drawTracks(
  g: CanvasRenderingContext2D,
  tracks: Track[],
  boost = 1,
) {
  g.lineCap = "round";
  g.globalCompositeOperation = "lighter";
  for (const [x0, y0, x1, y1, ef] of tracks) {
    g.strokeStyle = EF_COLORS[EF[ef] ?? "EF2"] ?? "#fff";
    g.globalAlpha = 0.22 + ef * 0.08;
    g.lineWidth = (0.6 + ef * 0.35) * boost;
    g.beginPath();
    g.moveTo(x0, y0);
    g.lineTo(x1 === x0 && y1 === y0 ? x1 + 0.6 * boost : x1, y1);
    g.stroke();
  }
  g.globalAlpha = 1;
  g.globalCompositeOperation = "source-over";
}

/** The lightning grid on the Albers canvas, one filled cell per grid square. */
export function drawLightning(
  g: CanvasRenderingContext2D,
  grid: Grid,
  ramp: readonly (readonly [number, string])[],
  alpha = 0.85,
) {
  for (let j = 0; j < grid.h; j++)
    for (let i = 0; i < grid.w; i++) {
      const v = grid.x10[j * grid.w + i] / 10;
      if (v < ramp[0][0]) continue;
      let c = ramp[0][1];
      for (const [t, col] of ramp) if (v >= t) c = col;
      const lat = grid.lat0 + j * grid.step;
      const lon = grid.lon0 + i * grid.step;
      const a = project(lon, lat);
      const b = project(lon + grid.step, lat + grid.step);
      g.fillStyle = c;
      g.globalAlpha = alpha;
      g.fillRect(
        Math.min(a.x, b.x),
        Math.min(a.y, b.y),
        Math.abs(b.x - a.x) + 0.8,
        Math.abs(b.y - a.y) + 0.8,
      );
    }
  g.globalAlpha = 1;
}

/** Climatology: where strong tornadoes have tracked since 1950 (top) and where lightning strikes most (bottom). */
export default function ClimoSplit() {
  const ctx = useScene();
  const colors = useColors();
  const RAMP = STEPS.map(
    (t, i) => [t, tvc(colors, `tv:climo:${i + 1}`)] as const,
  );
  const { data: tracks } = useFeed<Track[]>(
    "/api/climo/tornado?tracks&min=2&since=1950",
    86_400_000,
  );
  const { data: grid } = useFeed<Grid>("/api/climo/lightning?grid", 86_400_000);
  useEffect(() => {
    if (tracks && grid) ctx.done();
    // ctx.done is stable for this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tracks, grid]);
  return (
    <div className={s.split}>
      <AlbersPanel
        label="Where strong tornadoes track · EF2+ since 1950"
        deps={[tracks]}
        draw={(g) => tracks && drawTracks(g, tracks)}
      />
      <AlbersPanel
        label={`Lightning flashes per km² a year${grid ? ` · ${grid.first}–${grid.last}` : ""}`}
        deps={[grid, colors]}
        draw={(g) => grid && drawLightning(g, grid, RAMP)}
      />
    </div>
  );
}
