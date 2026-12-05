"use client";

import { useEffect, useMemo } from "react";
import { pick } from "@/lib/colors/pick";
import { lit } from "@/lib/colors/lit";
import { isMarine } from "@/lib/warnings/style";
import { KIND, magnitude, type Report } from "@/lib/warnings/reports";
import { CONUS, useColors, useFeed, useMapScene, useScene } from "../core";
import t from "../Tv.module.css";
import s from "./Scenes.module.css";
import b from "./Live.module.css";

type W = { event: string; color?: string; rank?: number };
const SHOWN = ["tornado", "hail", "wind", "flood", "funnel"] as const;

const time = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: "America/Chicago",
  });

/**
 * Warnings & Reports (Fix list #44 B1): every land warning in effect with the last 24 hours of
 * storm reports on top. Look "map" (A): map and a legend card. Look "board" (B, the owner's pick and the default): the map with a
 * live board of the newest reports.
 */
export default function WarnReports() {
  const ctx = useScene();
  const colors = useColors();
  const look = ctx.opt.look === "map" ? "map" : "board";
  const { data: geo } = useFeed<object>("/api/maps/geo?k=warnings", 120_000);
  const { data: list } = useFeed<{ items: W[] }>("/api/warnings", 120_000);
  const { data: rep } = useFeed<{ reports: Report[] }>(
    "/api/reports?hours=24",
    300_000,
  );
  const reports = useMemo(
    () =>
      (rep?.reports ?? []).filter((r) =>
        (SHOWN as readonly string[]).includes(r.kind),
      ),
    [rep],
  );
  const color = (k: Report["kind"]) =>
    pick(colors, `report:${k}`, KIND[k].color);

  const warnGroups = useMemo(() => {
    const m = new Map<
      string,
      { event: string; color: string; n: number; rank: number }
    >();
    for (const w of list?.items ?? []) {
      if (isMarine(w.event) || !/Warning|Emergency/.test(w.event)) continue;
      const g = m.get(w.event) ?? {
        event: w.event,
        color: w.color ?? pick(colors, "tv:alert", "#f5c86b"),
        n: 0,
        rank: w.rank ?? 0,
      };
      g.n++;
      m.set(w.event, g);
    }
    return [...m.values()].sort((a, c) => a.rank - c.rank || c.n - a.n);
  }, [list, colors]);
  const counts = useMemo(() => {
    const c: Partial<Record<Report["kind"], number>> = {};
    for (const r of reports) c[r.kind] = (c[r.kind] ?? 0) + 1;
    return c;
  }, [reports]);
  const warnTotal = warnGroups.reduce((a, g) => a + g.n, 0);

  useEffect(() => {
    if (list && rep)
      ctx.title({
        title: `${warnTotal} Warnings · ${reports.length} Reports`,
      });
    // ctx.title is stable for this scene
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list, rep, warnTotal, reports.length]);

  useMapScene(
    (kit) => {
      if (!geo || !rep) return;
      kit.src("tvwr-w", { type: "geojson", data: geo });
      kit.layer({
        id: "tvwr-wf",
        type: "fill",
        source: "tvwr-w",
        paint: { "fill-color": ["get", "fill"], "fill-opacity": 0.26 },
      });
      kit.layer({
        id: "tvwr-wl",
        type: "line",
        source: "tvwr-w",
        paint: { "line-color": ["get", "fill"], "line-width": 1.6 },
      });
      kit.src("tvwr-r", {
        type: "geojson",
        data: {
          type: "FeatureCollection",
          features: reports.map((r) => ({
            type: "Feature",
            properties: { c: color(r.kind), z: r.kind === "tornado" ? 2 : 1 },
            geometry: { type: "Point", coordinates: [r.lon, r.lat] },
          })),
        },
      });
      kit.layer({
        id: "tvwr-rg",
        type: "circle",
        source: "tvwr-r",
        paint: {
          "circle-radius": ["*", 9, ["get", "z"]],
          "circle-color": ["get", "c"],
          "circle-opacity": 0.25,
          "circle-blur": 0.8,
        },
      });
      kit.layer({
        id: "tvwr-rd",
        type: "circle",
        source: "tvwr-r",
        layout: { "circle-sort-key": ["get", "z"] },
        paint: {
          "circle-radius": ["*", 3.6, ["get", "z"]],
          "circle-color": ["get", "c"],
          "circle-stroke-color": pick(colors, "tv:ink", "#04060c"),
          "circle-stroke-width": 1,
        },
      });
      const us = kit.fit(
        CONUS,
        ctx.portrait
          ? { bottom: look === "board" ? 0.45 : 0.32 }
          : { right: look === "board" ? 0.38 : 0.3 },
      );
      kit.shot(
        { ...us, pitch: 8 },
        {
          ...us,
          zoom: us.zoom + 0.2,
          pitch: ctx.tier === "high" ? 34 : 18,
          bearing: -5,
        },
      );
      ctx.done();
    },
    [geo, rep, colors, look],
  );

  if (!list || !rep) return null;
  const legend = (
    <>
      <div className={s.list}>
        {warnGroups.slice(0, look === "board" ? 3 : 5).map((g, i) => (
          <div
            key={g.event}
            className={s.item}
            style={{
              ["--c" as string]: g.color,
              ["--t" as string]: lit(g.color),
              animationDelay: `${0.3 + i * 0.07}s`,
            }}
          >
            <i />
            <span>
              <b>{g.event.replace(/ Warning$/, "")}</b>
            </span>
            <em>{g.n}</em>
          </div>
        ))}
        {warnGroups.length === 0 && (
          <small className={b.muted}>No land warnings in effect.</small>
        )}
      </div>
      <div className={`${s.chips} ${b.gap}`}>
        {SHOWN.filter((k) => counts[k]).map((k) => (
          <span
            key={k}
            className={t.chip}
            style={{ ["--c" as string]: color(k) }}
          >
            {KIND[k].label} · {counts[k]}
          </span>
        ))}
        {reports.length === 0 && (
          <small className={b.muted}>
            No storm reports in the last 24 hours.
          </small>
        )}
      </div>
    </>
  );

  if (look === "map")
    return (
      <div className={`${t.card} ${s.legend}`}>
        <div className={t.cardHead}>Warnings and 24 h reports</div>
        {legend}
      </div>
    );

  const newest = reports.slice(0, ctx.portrait ? 4 : 6);
  return (
    <div className={`${t.card} ${b.board}`}>
      <div className={t.cardHead}>Latest storm reports</div>
      <ol className={b.feed}>
        {newest.map((r, i) => (
          <li
            key={`${r.valid}${r.lat}${r.lon}`}
            style={{
              ["--c" as string]: color(r.kind),
              animationDelay: `${0.25 + i * 0.08}s`,
            }}
          >
            <i />
            <span>
              <b>
                {KIND[r.kind].label}
                {magnitude(r) ? ` · ${magnitude(r)}` : ""}
              </b>
              <small>
                {r.city}, {r.st}
              </small>
            </span>
            <time>{time(r.valid)}</time>
          </li>
        ))}
      </ol>
      {legend}
    </div>
  );
}
