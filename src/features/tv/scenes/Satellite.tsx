"use client";

import { GIBS_LAYERS, gibsTiles, goesPaint } from "@/lib/sat/bands";
import { PRODUCTS, tileUrl } from "@/lib/radar/products";
import { CONUS, ago, useFeed, useMapScene, useScene } from "../core";
import { LegendCard } from "./kit";

/** GOES-19 GeoColor or infrared, the newest still frame, dimmed to read with radar on top. */
export default function Satellite() {
  const ctx = useScene();
  const id =
    ctx.opt.band === "ir"
      ? "GOES-East_ABI_Band13_Clean_Infrared"
      : "GOES-East_ABI_GeoColor";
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
    [t, failed],
  );

  return (
    <LegendCard
      title={
        ctx.opt.band === "ir"
          ? "GOES-19 infrared · radar"
          : "GOES-19 GeoColor · radar"
      }
      items={
        ctx.opt.band === "ir"
          ? [
              { label: "Warm, low clouds", color: "#8a8f99" },
              { label: "Cold cloud tops", color: "#3fbf5f" },
              { label: "Colder: deep storms", color: "#f5d33b" },
              { label: "Coldest: severe storm tops", color: "#e0342a" },
            ]
          : [{ label: "Radar under the clouds", color: "#2ee86b" }]
      }
      foot={t ? `NASA GIBS · frame ${ago(t)}` : failed ? "Newest frame" : ""}
    />
  );
}
