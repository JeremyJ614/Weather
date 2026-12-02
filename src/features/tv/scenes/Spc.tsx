"use client";

import { lit } from "@/lib/colors/lit";
import { useEffect } from "react";
import { tvc } from "@/lib/tv/colors";
import {
  CONUS,
  bboxCenter,
  useColors,
  useFeed,
  useMapScene,
  useScene,
  type Kit,
} from "../core";
import t from "../Tv.module.css";
import s from "./Scenes.module.css";

type Out = {
  title: string;
  legend: { label: string; color: string }[];
  top: number;
  data: {
    type: "FeatureCollection";
    features: {
      properties: { i: number };
      geometry: { coordinates?: unknown };
    }[];
  };
};

/** Fits the camera on the highest outlined level, rising out of a national view. */
export function focus(
  kit: Kit,
  feats: Out["data"]["features"],
  top: number,
  portrait: boolean,
  tier: string,
) {
  const best = feats.filter((f) => f.properties.i === top);
  const pts = best.map((f) => bboxCenter(f.geometry)).filter(Boolean) as [
    number,
    number,
  ][];
  const wide = kit.fit(CONUS, portrait ? { bottom: 0.3 } : { right: 0.3 });
  if (!pts.length)
    return kit.shot(wide, { ...wide, zoom: wide.zoom + 0.25, bearing: -4 });
  const c: [number, number] = [
    pts.reduce((a, p) => a + p[0], 0) / pts.length,
    pts.reduce((a, p) => a + p[1], 0) / pts.length,
  ];
  kit.shot(
    {
      ...wide,
      center: [(wide.center[0] + c[0]) / 2, (wide.center[1] + c[1]) / 2],
    },
    {
      center: c,
      zoom: wide.zoom + (top <= 1 ? 0.7 : 1.1),
      pitch: tier === "high" ? 48 : tier === "mid" ? 36 : 0,
      bearing: -12,
    },
  );
}

/** Draws outlook polygons as glowing (and, on capable phones, raised) layers. General thunder
 * (the categorical outlook's level 0) is drawn as a soft green dashed line, as on the Panorama. */
export function drawAreas(
  kit: Kit,
  id: string,
  data: object,
  tier: string,
  tstm = false,
  /** General thunder's line (Admin → Weather Center TV → Colors). */
  green = "#9be3a6",
) {
  const lineColor = tstm
    ? ["case", ["==", ["get", "i"], 0], green, ["get", "fill"]]
    : ["get", "fill"];
  const solid = tstm ? ["!=", ["get", "i"], 0] : ["has", "i"];
  kit.src(id, { type: "geojson", data });
  if (tier !== "low")
    kit.layer({
      id: `${id}-x`,
      type: "fill-extrusion",
      source: id,
      filter: solid,
      paint: {
        "fill-extrusion-color": ["get", "fill"],
        "fill-extrusion-height": ["*", ["+", ["get", "i"], 1], 22000],
        "fill-extrusion-base": ["*", ["get", "i"], 22000],
        "fill-extrusion-opacity": 0.42,
      },
    });
  else
    kit.layer({
      id: `${id}-f`,
      type: "fill",
      source: id,
      filter: solid,
      paint: { "fill-color": ["get", "fill"], "fill-opacity": 0.3 },
    });
  kit.layer({
    id: `${id}-g`,
    type: "line",
    source: id,
    paint: {
      "line-color": lineColor,
      "line-width": 12,
      "line-blur": 9,
      "line-opacity": 0.55,
    },
  });
  kit.layer({
    id: `${id}-l`,
    type: "line",
    source: id,
    filter: solid,
    paint: { "line-color": ["get", "fill"], "line-width": 2.4 },
  });
  if (tstm)
    kit.layer({
      id: `${id}-t`,
      type: "line",
      source: id,
      filter: ["==", ["get", "i"], 0],
      paint: {
        "line-color": green,
        "line-width": 2,
        "line-dasharray": [2, 2],
      },
    });
}

/** Any SPC Day 1–2 outlook (overview, tornado, hail, wind, likelihood or intensity, probability). */
export default function Spc() {
  const ctx = useScene();
  const colors = useColors();
  const day = Number(ctx.opt.day ?? 1);
  const q = `day=${day}&hazard=${ctx.opt.hazard ?? "cat"}&intensity=${ctx.opt.intensity ? 1 : 0}&prob=${ctx.opt.prob ? 1 : 0}`;
  const { data, failed } = useFeed<Out>(`/api/tv/spc?${q}`, 600_000);
  useMapScene(
    (kit) => {
      if (!data) return;
      drawAreas(
        kit,
        "tvspc",
        data.data,
        ctx.tier,
        !ctx.opt.prob && (ctx.opt.hazard ?? "cat") === "cat",
        tvc(colors, "tv:spc:tstm"),
      );
      focus(kit, data.data.features, data.top, ctx.portrait, ctx.tier);
      ctx.done();
    },
    [data, colors],
  );
  useEffect(() => {
    if (failed) ctx.done();
  }, [failed, ctx]);
  if (!data)
    return failed ? (
      <p className={s.note}>SPC isn&apos;t answering right now</p>
    ) : null;
  const cat = !ctx.opt.prob && (ctx.opt.hazard ?? "cat") === "cat";
  const none = data.top < (cat ? 1 : 0);
  return (
    <>
      {none && (
        <p className={s.note}>
          No{" "}
          {ctx.opt.hazard && ctx.opt.hazard !== "cat"
            ? "risk area"
            : "severe risk"}{" "}
          outlined
          <small>
            {cat && data.top === 0
              ? `Only general thunderstorms are outlined for Day ${day}.`
              : `The Storm Prediction Center has nothing drawn for Day ${day} right now.`}
          </small>
        </p>
      )}
      <div className={`${t.card} ${s.legend}`}>
        <div className={t.cardHead}>{data.title}</div>
        <div className={s.list}>
          {data.legend.map((l, i) => (
            <div
              key={l.label}
              className={s.item}
              style={{
                ["--c" as string]: l.color,
                ["--t" as string]: lit(l.color),
                opacity: i <= data.top ? 1 : 0.35,
                animationDelay: `${0.3 + i * 0.07}s`,
              }}
            >
              <i />
              <span>
                <b
                  style={{
                    color: i <= data.top ? undefined : "var(--tv-text)",
                  }}
                >
                  {l.label}
                </b>
              </span>
              {i === data.top && (
                <span className={t.chip} style={{ ["--c" as string]: l.color }}>
                  Highest
                </span>
              )}
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
