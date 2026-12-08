"use client";

import { useEffect, useState } from "react";
import { EF_COLORS } from "@/lib/colors/ef";
import { MAP_H, MAP_W } from "@/lib/map/usAlbers";
import { warpAlbers, warpedUrl, type Corners } from "@/lib/map/albersWarp";
import { tvc } from "@/lib/tv/colors";
import { CONUS, useColors, useFeed, useMapScene, useScene } from "../core";
import {
  STEPS,
  drawLightning,
  drawTracks,
  type Grid,
  type Track,
} from "./ClimoSplit";
import { LegendCard } from "./kit";

/**
 * Climatology on the real map (`opt.layer`): where strong tornadoes have tracked since 1950, or
 * where lightning strikes most. Drawn on our Albers canvas like the split screen, then resampled
 * onto the map's projection so any basemap (Admin → Maps, Jay's Social Corner) can sit under it.
 */
export default function ClimoMap() {
  const ctx = useScene();
  const colors = useColors();
  const layer = ctx.opt.layer === "lightning" ? "lightning" : "tornado";
  const ramp = STEPS.map(
    (t, i) => [t, tvc(colors, `tv:climo:${i + 1}`)] as const,
  );
  const { data: tracks } = useFeed<Track[]>(
    layer === "tornado" ? "/api/climo/tornado?tracks&min=2&since=1950" : null,
    86_400_000,
  );
  const { data: grid } = useFeed<Grid>(
    layer === "lightning" ? "/api/climo/lightning?grid" : null,
    86_400_000,
  );
  const { data: base } = useFeed<{ nation: string }>(
    "/api/maps/base",
    86_400_000,
  );
  const [over, setOver] = useState<{
    url: string;
    coordinates: Corners;
  } | null>(null);
  const none = layer === "tornado" ? tracks?.length === 0 : grid?.w === 0;

  useEffect(() => {
    const data = layer === "tornado" ? tracks : grid;
    if (!data || none || !base) return;
    let on = true;
    let made: string | null = null;
    (async () => {
      const k = ctx.tier === "low" ? 2 : 3;
      const c = document.createElement("canvas");
      c.width = MAP_W * k;
      c.height = MAP_H * k;
      const g = c.getContext("2d")!;
      g.scale(k, k);
      if (layer === "tornado") drawTracks(g, tracks!, 1.7);
      else drawLightning(g, grid!, ramp, 0.88);
      const w = warpAlbers(c, c.width, c.height, {
        clip: new Path2D(base.nation),
        width: ctx.tier === "low" ? 900 : 1400,
      });
      const url = await warpedUrl(w);
      if (!url) return;
      if (!on) return URL.revokeObjectURL(url);
      made = url;
      setOver({ url, coordinates: w.coordinates });
    })();
    return () => {
      on = false;
      if (made) URL.revokeObjectURL(made);
    };
    // The owner's colors are read once per screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layer, tracks, grid, none, base, ctx.tier]);

  useMapScene(
    (kit) => {
      if (over) {
        kit.src("climo", {
          type: "image",
          url: over.url,
          coordinates: over.coordinates,
        });
        kit.layer({
          id: "climo",
          type: "raster",
          source: "climo",
          paint: {
            "raster-opacity": 0.96,
            "raster-fade-duration": 0,
            "raster-resampling": "linear",
          },
        });
      }
      if (!over && !none) return;
      const us = kit.fit(
        CONUS,
        ctx.portrait ? { bottom: 0.2 } : { bottom: 0.16 },
      );
      kit.shot(us, {
        ...us,
        zoom: us.zoom + 0.12,
        pitch: ctx.tier === "high" ? 16 : 5,
        bearing: -2,
      });
      ctx.done();
    },
    [over, none],
  );

  return layer === "tornado" ? (
    <LegendCard
      title="Strong tornado tracks · EF2+ since 1950"
      items={["EF2", "EF3", "EF4", "EF5"].map((e) => ({
        label: e,
        color: EF_COLORS[e] ?? "#fff",
      }))}
      foot="Every track NOAA has on record since 1950"
    />
  ) : (
    <LegendCard
      title={`Lightning flashes per km² a year${grid ? ` · ${grid.first}–${grid.last}` : ""}`}
      items={ramp.map(([t, color]) => ({ label: String(t), color }))}
    />
  );
}
