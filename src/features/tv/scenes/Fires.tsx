"use client";

import { lit } from "@/lib/colors/lit";
import { useMemo } from "react";
import { tvc } from "@/lib/tv/colors";
import { CONUS, useColors, useFeed, useMapScene, useScene } from "../core";
import t from "../Tv.module.css";
import { LegendCard } from "./kit";
import s from "./Scenes.module.css";

type Fire = {
  geometry: { coordinates: [number, number] };
  properties: {
    id: string;
    name: string;
    acres: number;
    color: string;
    contain?: string;
  };
};
type FC = { type: "FeatureCollection"; features: Fire[] };

const CONTAIN: Record<string, string> = {
  low: "Little containment",
  mid: "Partly contained",
  high: "Mostly contained",
};
const stateOf = (id: string) => /^\d{4}-([A-Z]{2})/.exec(id)?.[1] ?? "";
const acres = (n: number) =>
  n >= 1000 ? `${Math.round(n / 100) / 10}K` : String(Math.round(n));

/** Active wildfires as SPC-style report dots (sized by acres) or the five biggest as a list. */
export default function Fires() {
  const ctx = useScene();
  const colors = useColors();
  const list = ctx.opt.view === "list";
  const { data } = useFeed<FC>("/api/fire/map?layer=fires", 900_000);
  const top = useMemo(
    () =>
      [...(data?.features ?? [])]
        .sort((a, b) => b.properties.acres - a.properties.acres)
        .slice(0, 5),
    [data],
  );
  const legend = useMemo(() => {
    const m = new Map<string, string>();
    for (const f of data?.features ?? [])
      m.set(
        CONTAIN[f.properties.contain ?? ""] ?? "Active",
        f.properties.color,
      );
    return [...m].map(([label, color]) => ({ label, color }));
  }, [data]);

  useMapScene(
    (kit) => {
      if (!data) return;
      kit.src("tvf", { type: "geojson", data });
      kit.layer({
        id: "tvf-glow",
        type: "circle",
        source: "tvf",
        paint: {
          "circle-color": ["get", "color"],
          "circle-radius": [
            "interpolate",
            ["linear"],
            ["ln", ["+", ["get", "acres"], 1]],
            4,
            9,
            12,
            30,
          ],
          "circle-blur": 1,
          "circle-opacity": 0.55,
        },
      });
      kit.layer({
        id: "tvf-dot",
        type: "circle",
        source: "tvf",
        layout: { "circle-sort-key": ["get", "acres"] },
        paint: {
          "circle-color": ["get", "color"],
          "circle-radius": [
            "interpolate",
            ["linear"],
            ["ln", ["+", ["get", "acres"], 1]],
            4,
            4,
            12,
            12,
          ],
          "circle-stroke-color": tvc(colors, "tv:outline"),
          "circle-stroke-width": 1.6,
        },
      });
      const us = kit.fit(
        CONUS,
        ctx.portrait ? { bottom: 0.34 } : { right: 0.32 },
      );
      const big = top[0]?.geometry.coordinates;
      kit.shot(
        us,
        list && big
          ? {
              center: big,
              zoom: us.zoom + 2.2,
              pitch: ctx.tier === "high" ? 55 : 35,
              bearing: -15,
            }
          : {
              ...us,
              zoom: us.zoom + 0.25,
              pitch: ctx.tier === "high" ? 30 : 15,
              bearing: -4,
            },
      );
      ctx.done();
      ctx.title({
        title: list
          ? "The Five Biggest Fires"
          : `${data.features.length} Active Wildfires`,
      });
    },
    [data, list, colors],
  );

  if (!data) return null;
  if (!list)
    return (
      <LegendCard
        title="Wildfires · dot size = acres"
        items={legend}
        foot="NIFC incidents, 10+ acres"
      />
    );
  return (
    <div className={`${t.card} ${s.side}`}>
      <div className={t.cardHead}>Largest active fires</div>
      <div className={s.list}>
        {top.map((f, i) => (
          <div
            key={f.properties.id}
            className={s.item}
            style={{
              ["--c" as string]: f.properties.color,
              ["--t" as string]: lit(f.properties.color),
              animationDelay: `${0.3 + i * 0.1}s`,
            }}
          >
            <i />
            <span>
              <b>
                {i + 1}. {f.properties.name}
              </b>
              <small>
                {stateOf(f.properties.id)} ·{" "}
                {CONTAIN[f.properties.contain ?? ""] ?? "Active"}
              </small>
            </span>
            <em>{acres(f.properties.acres)}</em>
          </div>
        ))}
      </div>
      <div className={s.foot}>Acres burned · NIFC</div>
    </div>
  );
}
