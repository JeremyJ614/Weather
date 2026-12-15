"use client";

import { useEffect, useMemo, useState } from "react";
import { dataFetch, dataUrls, latest } from "@/lib/data/branch";
import {
  lut,
  stops,
  TICKS,
  type CodeTable,
  type Kind,
} from "@/features/sevenday/codes";
import { unproject } from "@/lib/map/usAlbers";
import { warpAlbers, warpedUrl, type Corners } from "@/lib/map/albersWarp";
import { tvc } from "@/lib/tv/colors";
import { CONUS, useColors, useFeed, useMapScene, useScene } from "../core";
import { LegendCard } from "./kit";
import s from "./Albers.module.css";

type Meta = {
  start: string;
  end: string;
  scale: number;
  codes: CodeTable;
  max: { in: number; x: number; y: number; near: string };
  total?: string;
};

/**
 * The last seven days of rain (MRMS) or snow (NOHRSC): the week's total laid on the real map, so
 * every basemap (Admin → Maps, Jay's Social Corner) can sit under it. The daily build draws on
 * our Albers canvas; `warpAlbers` resamples it onto the map's own projection.
 */
export default function SevenDay() {
  const ctx = useScene();
  const colors = useColors();
  const kind = (ctx.opt.kind === "snow" ? "snow" : "rain") as Kind;
  const ramp = useMemo(() => stops(kind, colors), [kind, colors]);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [img, setImg] = useState<ImageBitmap | null>(null);
  const [none, setNone] = useState(false);
  const [over, setOver] = useState<{
    url: string;
    coordinates: Corners;
  } | null>(null);
  const { data: base } = useFeed<{ nation: string }>(
    "/api/maps/base",
    86_400_000,
  );

  useEffect(() => {
    let on = true;
    (async () => {
      const l = await latest();
      if (!l?.[kind]) return on && setNone(true);
      const m = (await (
        await dataFetch(l, `${kind}/meta.json`)
      ).json()) as Meta;
      if (!on) return;
      setMeta(m);
      if (!m.total) return on && setNone(true);
      const { buildTotal } = await import("@/features/sevenday/build");
      const f = await buildTotal({
        kind: "total",
        urls: dataUrls(l, `${kind}/${m.total}`),
        // Always over a real basemap here: light amounts as a tint (bug 317).
        lut: lut(m.codes, ramp, true),
        w: 975 * m.scale,
        h: 610 * m.scale,
      });
      const bmp = await createImageBitmap(f.png);
      if (on) setImg(bmp);
    })().catch(() => on && setNone(true));
    return () => {
      on = false;
    };
    // The owner's colors are read once per screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind]);

  // The picture, resampled onto the map's projection.
  useEffect(() => {
    if (!img || !base) return;
    let on = true;
    let made: string | null = null;
    (async () => {
      const w = warpAlbers(img, img.width, img.height, {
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
  }, [img, base, ctx.tier]);

  const fmt = (v: number) =>
    v >= 10 ? Math.round(v) : Math.round(v * 10) / 10;

  useMapScene(
    (kit) => {
      if (over) {
        kit.src("sd7", {
          type: "image",
          url: over.url,
          coordinates: over.coordinates,
        });
        kit.layer({
          id: "sd7",
          type: "raster",
          source: "sd7",
          paint: {
            "raster-opacity": 0.94,
            "raster-fade-duration": 0,
            "raster-resampling": "linear",
          },
        });
        if (meta?.max && meta.max.in > 0) {
          const { lon, lat } = unproject(meta.max.x, meta.max.y);
          kit.src("sd7-max", {
            type: "geojson",
            data: {
              type: "FeatureCollection",
              features: [
                {
                  type: "Feature",
                  properties: { t: `${fmt(meta.max.in)}" ${meta.max.near}` },
                  geometry: { type: "Point", coordinates: [lon, lat] },
                },
              ],
            },
          });
          kit.layer({
            id: "sd7-ring",
            type: "circle",
            source: "sd7-max",
            paint: {
              "circle-radius": 11,
              "circle-color": "rgba(0,0,0,0)",
              "circle-stroke-width": 2.5,
              "circle-stroke-color": tvc(colors, "tv:line"),
            },
          });
          kit.layer({
            id: "sd7-label",
            type: "symbol",
            source: "sd7-max",
            layout: {
              "text-field": ["get", "t"],
              "text-font": kit.bold(),
              "text-size": 16,
              "text-anchor": "left",
              "text-offset": [1.1, 0],
              "text-allow-overlap": true,
            },
            paint: {
              "text-color": tvc(colors, "tv:line"),
              "text-halo-color": "rgba(0,0,0,0.88)",
              "text-halo-width": 2,
            },
          });
        }
      }
      if (!over && !none) return;
      const us = kit.fit(
        CONUS,
        ctx.portrait ? { bottom: 0.22 } : { bottom: 0.18 },
      );
      kit.shot(us, {
        ...us,
        zoom: us.zoom + 0.12,
        pitch: ctx.tier === "high" ? 18 : 6,
        bearing: -2,
      });
      ctx.done();
    },
    [over, none, meta],
  );

  const day = (iso?: string) =>
    iso
      ? new Date(iso).toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
        })
      : "";
  return (
    <>
      {none ? (
        <p className={s.none}>
          The week&apos;s {kind} map isn&apos;t built yet.
        </p>
      ) : (
        <LegendCard
          title={
            kind === "rain" ? "Rain total, inches" : "Snowfall total, inches"
          }
          items={TICKS[kind].map((t) => {
            let c = ramp[0].color;
            for (const r of ramp) if (t >= r.at) c = r.color;
            return { label: `${t}"`, color: c };
          })}
          foot={
            meta?.max
              ? `${day(meta.start)} – ${day(meta.end)} · most ${fmt(meta.max.in)}" near ${meta.max.near}`
              : undefined
          }
        />
      )}
    </>
  );
}
