"use client";

import { GIBS_LAYERS, gibsTiles, goesPaint } from "@/lib/sat/bands";
import { PRODUCTS, tileUrl } from "@/lib/radar/products";
import { sunPosition } from "@/lib/sky/astro";
import { CONUS, ago, useFeed, useMapScene, useScene } from "../core";
import { LegendCard } from "./kit";

/** The band picks (`opt.band`) and the legend each one gets. */
const BAND: Record<
  string,
  { id: string; title: string; legend: { label: string; color: string }[] }
> = {
  geocolor: {
    id: "GOES-East_ABI_GeoColor",
    title: "GOES-19 GeoColor",
    legend: [],
  },
  visible: {
    id: "GOES-East_ABI_Band2_Red_Visible_1km",
    title: "GOES-19 Visible",
    legend: [
      { label: "Bright: thick, tall cloud", color: "#f2f4f8" },
      { label: "Gray: thin or low cloud", color: "#8a8f99" },
      { label: "Dark: land and water", color: "#2b2f38" },
    ],
  },
  ir: {
    id: "GOES-East_ABI_Band13_Clean_Infrared",
    title: "GOES-19 infrared",
    legend: [
      { label: "Warm, low clouds", color: "#8a8f99" },
      { label: "Cold cloud tops", color: "#3fbf5f" },
      { label: "Colder: deep storms", color: "#f5d33b" },
      { label: "Coldest: severe storm tops", color: "#e0342a" },
    ],
  },
  airmass: {
    id: "GOES-East_ABI_Air_Mass",
    title: "GOES-19 Air Mass",
    legend: [
      { label: "Green: warm, moist air", color: "#3fbf5f" },
      { label: "Red to orange: dry, sinking air", color: "#e0553a" },
      { label: "Blue: cold polar air", color: "#4f7be8" },
    ],
  },
  dust: {
    id: "GOES-East_ABI_Dust",
    title: "GOES-19 Dust",
    legend: [
      { label: "Pink and magenta: blowing dust", color: "#e052c4" },
      { label: "Dark red: thick high cloud", color: "#a52a2a" },
      { label: "Blue-green: clear, cooler air", color: "#2fa0a8" },
    ],
  },
  fire: {
    id: "GOES-East_ABI_FireTemp",
    title: "GOES-19 Fire Temperature",
    legend: [
      { label: "Red: a cooler fire", color: "#e0342a" },
      { label: "Orange to yellow: hotter", color: "#f5a02b" },
      { label: "White: the hottest", color: "#fff3c4" },
    ],
  },
};

/**
 * GOES-19 on the map (any GIBS band of Satellite Studio), the newest still frame, dimmed to read
 * with radar on top. `opt.band` picks the band, `opt.radar` "off" leaves the radar out.
 */
export default function Satellite() {
  const ctx = useScene();
  const band = BAND[String(ctx.opt.band ?? "geocolor")] ?? BAND.geocolor;
  const id = band.id;
  const radarOn = String(ctx.opt.radar ?? "on") !== "off";
  const layer = GIBS_LAYERS.find((l) => l.id === id) ?? GIBS_LAYERS[0];
  const { data, failed } = useFeed<{ times: string[] }>(
    `/api/sat/times?l=${id}`,
    300_000,
  );
  const t = data?.times.at(-1);

  useMapScene(
    (kit) => {
      if (!t && !failed) return;
      kit.src("tvs", {
        type: "raster",
        tiles: [gibsTiles(layer.id, layer.level, t ?? "default")],
        tileSize: 256,
        maxzoom: layer.level,
      });
      kit.layer({
        id: "tvs",
        type: "raster",
        source: "tvs",
        paint: { ...goesPaint(true, layer.rgb), "raster-fade-duration": 0 },
      });
      if (radarOn) {
        const p = PRODUCTS.find((x) => x.id === "n0q") ?? PRODUCTS[0];
        const radar = tileUrl(p, Math.floor(Date.now() / 300_000));
        kit.src("tvs-r", { type: "raster", tiles: [radar], tileSize: 256 });
        // A dark copy under the radar keeps it readable over bright clouds.
        kit.layer({
          id: "tvs-halo",
          type: "raster",
          source: "tvs-r",
          paint: { "raster-brightness-max": 0, "raster-opacity": 0.55 },
        });
        kit.layer({
          id: "tvs-radar",
          type: "raster",
          source: "tvs-r",
          paint: { "raster-opacity": 0.95 },
        });
      }
      const us = kit.fit(
        CONUS,
        ctx.portrait ? { bottom: 0.22 } : { bottom: 0.18 },
      );
      kit.shot(us, {
        ...us,
        zoom: us.zoom + 0.3,
        pitch: ctx.tier === "high" ? 30 : 15,
        bearing: -4,
      });
      ctx.done();
    },
    [t, failed, radarOn, id],
  );

  // Visible and Fire Temperature are dark when the sun is down over the lower 48.
  const night =
    !!layer.night && !!t && sunPosition(new Date(t), 38, -95).altitude < -3;
  return (
    <LegendCard
      title={`${band.title}${radarOn ? " · radar" : ""}`}
      items={[
        ...band.legend,
        ...(radarOn
          ? [{ label: "Radar under the clouds", color: "#2ee86b" }]
          : []),
      ]}
      foot={
        t
          ? `NASA GIBS · frame ${ago(t)}${night ? " · dark right now" : ""}`
          : failed
            ? "Newest frame"
            : ""
      }
    />
  );
}
