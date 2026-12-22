"use client";

import { lit } from "@/lib/colors/lit";
import { useEffect, useMemo } from "react";
import {
  CONUS,
  ago,
  bboxCenter,
  useFeed,
  useMapScene,
  useScene,
} from "../core";
import t from "../Tv.module.css";
import s from "./Scenes.module.css";

type Area = {
  properties: {
    id: string;
    name: string;
    out: number;
    fill: string;
    utilities?: string;
  };
  geometry: { coordinates?: unknown };
};
type Out = {
  updated: string;
  stale?: boolean;
  source?: "utilities" | "odin";
  areas: { type: "FeatureCollection"; features: Area[] };
};

const fmt = (n: number) => n.toLocaleString("en-US");

/** Power outages by county (the utilities' own maps) with the five hardest-hit places. */
export default function Outages() {
  const ctx = useScene();
  const { data, failed } = useFeed<Out>("/api/outages", 600_000);
  // A feed that fails must still finish the clip, with an honest card (bug 308).
  useEffect(() => {
    if (failed && !data) {
      ctx.title({ title: "Power Outages" });
      ctx.done();
    }
  }, [failed, data, ctx]);
  const top = useMemo(
    () =>
      [...(data?.areas.features ?? [])]
        .sort((a, b) => b.properties.out - a.properties.out)
        .slice(0, 5),
    [data],
  );
  const total = useMemo(
    () =>
      (data?.areas.features ?? []).reduce(
        (a, f) => a + (f.properties.out || 0),
        0,
      ),
    [data],
  );

  useMapScene(
    (kit) => {
      if (!data) return;
      kit.src("tvo", { type: "geojson", data: data.areas });
      kit.layer({
        id: "tvo-f",
        type: "fill",
        source: "tvo",
        paint: { "fill-color": ["get", "fill"], "fill-opacity": 0.6 },
      });
      kit.layer({
        id: "tvo-g",
        type: "line",
        source: "tvo",
        paint: {
          "line-color": ["get", "fill"],
          "line-width": 8,
          "line-blur": 6,
          "line-opacity": 0.6,
        },
      });
      kit.layer({
        id: "tvo-l",
        type: "line",
        source: "tvo",
        paint: { "line-color": ["get", "fill"], "line-width": 1.6 },
      });
      const us = kit.fit(
        CONUS,
        ctx.portrait ? { bottom: 0.36 } : { right: 0.32 },
      );
      const c = top[0] ? bboxCenter(top[0].geometry) : null;
      kit.shot(
        us,
        c
          ? {
              center: c,
              zoom: us.zoom + 1.3,
              pitch: ctx.tier === "high" ? 45 : 25,
              bearing: -8,
            }
          : { ...us, zoom: us.zoom + 0.2 },
      );
      ctx.done();
      ctx.title({ title: `${fmt(total)} Without Power` });
    },
    [data],
  );

  if (!data)
    return failed ? (
      <div className={`${t.card} ${s.side}`}>
        <div className={t.cardHead}>Power outages</div>
        <p style={{ fontSize: "calc(var(--u) * 22)" }}>
          The outage sources aren&apos;t answering right now.
        </p>
      </div>
    ) : null;
  return (
    <div className={`${t.card} ${s.side}`}>
      <div className={t.cardHead}>Most customers out</div>
      <div className={s.list}>
        {top.map((f, i) => (
          <div
            key={f.properties.id}
            className={s.item}
            style={{
              ["--c" as string]: f.properties.fill,
              ["--t" as string]: lit(f.properties.fill),
              animationDelay: `${0.3 + i * 0.08}s`,
            }}
          >
            <i />
            <span>
              <b>{f.properties.name.replace(/ County/, "")}</b>
            </span>
            <em>{fmt(f.properties.out)}</em>
          </div>
        ))}
        {top.length === 0 && (
          <p style={{ fontSize: "calc(var(--u) * 22)" }}>
            No reported outages right now.
          </p>
        )}
      </div>
      <div className={s.foot}>
        {data.source === "odin" ? "DOE ODIN" : "Utility outage maps"} ·{" "}
        {data.stale
          ? `no new numbers since ${new Date(data.updated).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}`
          : `updated ${ago(data.updated)}`}{" "}
        · only reporting utilities
      </div>
    </div>
  );
}
