"use client";

import { useEffect, useMemo, useState } from "react";
import { PRODUCTS, resilientTileUrl } from "@/lib/radar/products";
import { RADAR_QR } from "@/lib/social/qr";
import { tvc } from "@/lib/tv/colors";
import { CONUS, useColors, useFeed, useMapScene, useScene } from "../core";
import b from "./Breaking.module.css";

type W = {
  id: string;
  event: string;
  area: string;
  states?: string[];
  sent: string;
  expires: string;
  sender: string;
  color?: string;
  rank: number;
  pds?: boolean;
  tags?: string[];
};
type Con = { total: number; band: { label: string; color: string } };
type Geo = {
  type: "FeatureCollection";
  features: {
    geometry: GeoJSON.Geometry;
    properties: { event: string; fill: string };
  }[];
};

const SEVERE =
  /Tornado|Severe Thunderstorm|Flash Flood|Extreme Wind|Hurricane|Storm Surge|Blizzard|Ice Storm|Snow Squall/;
const short = (e: string) =>
  e.replace(/ Warning$/, "").replace("Severe Thunderstorm", "Severe T-Storm");
const counties = (a: string, n: number) => {
  const l = a.split(/;\s*/).map((x) => x.replace(/,\s*[A-Z]{2}$/, ""));
  return l.slice(0, n).join(", ") + (l.length > n ? ` +${l.length - n}` : "");
};

function bbox(g: GeoJSON.Geometry): [number, number, number, number] {
  let w = 180,
    s = 90,
    e = -180,
    n = -90;
  const walk = (c: unknown): void => {
    if (typeof (c as number[])[0] === "number") {
      const [x, y] = c as number[];
      w = Math.min(w, x);
      e = Math.max(e, x);
      s = Math.min(s, y);
      n = Math.max(n, y);
    } else (c as unknown[]).forEach(walk);
  };
  walk((g as { coordinates: unknown }).coordinates);
  return [w, s, e, n];
}

/**
 * Breaking Coverage Wall (W3-1): a network newsroom look for big days. Radar and warning
 * polygons on the shared map (any basemap, 2D or tilted, any size), a red breaking banner with a
 * live clock, a ticker that slides in each new warning, the storm to watch, the SSWXCon dial and
 * a QR code to the live radar. Four layouts: the full wall, radar focus, storm focus and a
 * lower third for streams.
 */
export default function BreakingWall() {
  const ctx = useScene();
  const colors = useColors();
  const layout = String(ctx.opt.layout ?? "wall");
  const zoom = String(ctx.opt.zoom ?? (layout === "storm" ? "storm" : "us"));
  const head = String(ctx.opt.head ?? "").trim();
  const showRadar = ctx.opt.radar !== "off";
  const { data: list } = useFeed<{ items: W[] }>("/api/warnings", 60_000);
  const { data: geo } = useFeed<Geo>("/api/maps/geo?k=warnings", 60_000);
  const { data: con } = useFeed<Con>("/api/sswxcon", 120_000);
  const [now, setNow] = useState(() => Date.now());
  const [k, setK] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const severe = useMemo(
    () =>
      (list?.items ?? []).filter(
        (w) => SEVERE.test(w.event) && /Warning|Emergency/.test(w.event),
      ),
    [list],
  );
  const ticker = useMemo(
    () => [...severe].sort((a, b) => b.sent.localeCompare(a.sent)).slice(0, 14),
    [severe],
  );
  const top = severe[0] ?? null;
  const tor = severe.filter((w) => /Tornado/.test(w.event)).length;
  // A new ticker item every 3.6 s.
  useEffect(() => {
    if (!ticker.length) return;
    const t = setInterval(() => setK((x) => (x + 1) % ticker.length), 3600);
    return () => clearInterval(t);
  }, [ticker.length]);

  useMapScene(
    (kit) => {
      if (!geo) return;
      if (showRadar) {
        const p = PRODUCTS.find((x) => x.id === "n0q") ?? PRODUCTS[0];
        kit.src("bw-r", {
          type: "raster",
          tiles: [resilientTileUrl(p, Math.floor(Date.now() / 300_000), "")],
          tileSize: 256,
        });
        kit.layer({
          id: "bw-r",
          type: "raster",
          source: "bw-r",
          paint: { "raster-opacity": 0.85, "raster-fade-duration": 0 },
        });
      }
      kit.src("bw-w", { type: "geojson", data: geo });
      kit.layer({
        id: "bw-wf",
        type: "fill",
        source: "bw-w",
        paint: { "fill-color": ["get", "fill"], "fill-opacity": 0.22 },
      });
      kit.layer({
        id: "bw-wg",
        type: "line",
        source: "bw-w",
        paint: {
          "line-color": ["get", "fill"],
          "line-width": 10,
          "line-blur": 8,
          "line-opacity": 0.6,
        },
      });
      kit.layer({
        id: "bw-wl",
        type: "line",
        source: "bw-w",
        paint: { "line-color": ["get", "fill"], "line-width": 2.2 },
      });
      kit.layer({
        id: "bw-wt",
        type: "symbol",
        source: "bw-w",
        minzoom: 5,
        layout: {
          "text-field": ["get", "event"],
          "text-font": kit.bold(),
          "text-size": 12,
          "symbol-placement": "point",
        },
        paint: {
          "text-color": tvc(colors, "tv:text"),
          "text-halo-color": tvc(colors, "tv:ink"),
          "text-halo-width": 1.5,
        },
      });
      const worst = geo.features.at(-1);
      const pad = ctx.portrait
        ? { top: 0.16, bottom: 0.38 }
        : layout === "lower"
          ? { bottom: 0.2, top: 0.12 }
          : { top: 0.14, right: 0.34, bottom: 0.16 };
      const box: [number, number, number, number] =
        zoom === "storm" && worst
          ? (() => {
              const [w, s, e, n] = bbox(worst.geometry);
              return [w - 1.2, s - 0.8, e + 1.2, n + 0.8];
            })()
          : CONUS;
      const cam = kit.fit(box, pad);
      kit.shot(
        { ...cam, pitch: 8 },
        {
          ...cam,
          zoom: cam.zoom + 0.2,
          pitch: ctx.tier === "high" ? 34 : 20,
          bearing: -5,
        },
      );
      ctx.done();
    },
    [geo, zoom, layout, showRadar, colors],
  );

  const clock = new Date(now).toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
  });
  const t = ticker[k];
  const red = tvc(colors, "tv:alert");
  const left = top
    ? Math.max(0, Math.round((Date.parse(top.expires) - now) / 60_000))
    : 0;
  const headline =
    head ||
    (tor >= 3
      ? `${tor} Tornado Warnings in Effect`
      : severe.length
        ? `${severe.length} Severe Warnings in Effect`
        : "Severe Weather Coverage");

  return (
    <div
      className={b.root}
      data-layout={layout}
      data-portrait={ctx.portrait || undefined}
      style={{ ["--red" as string]: red }}
    >
      <div className={b.banner}>
        <span className={b.breaking}>
          <i />
          BREAKING
        </span>
        <b className={b.head} key={headline}>
          {headline}
        </b>
        <span className={b.clock}>
          <i /> LIVE {clock}
        </span>
      </div>

      {layout !== "lower" && top && (
        <section
          className={b.storm}
          key={top.id}
          style={{ ["--c" as string]: top.color ?? red }}
        >
          <span className={b.eyebrow}>Storm to watch</span>
          <b className={b.event}>{short(top.event)}</b>
          {top.pds && (
            <span className={b.pds}>Particularly dangerous situation</span>
          )}
          <span className={b.area}>
            {counties(top.area, layout === "storm" ? 6 : 3)}
          </span>
          <div className={b.tags}>
            {(top.tags ?? []).slice(0, 3).map((x) => (
              <span key={x}>{x}</span>
            ))}
          </div>
          <span className={b.meta}>
            NWS {top.sender} · {left ? `${left} min left` : "expiring"}
          </span>
        </section>
      )}

      {layout === "wall" || layout === "storm" ? (
        <aside className={b.side}>
          {con && (
            <div
              className={b.dial}
              style={{ ["--c" as string]: con.band.color }}
            >
              <svg viewBox="0 0 100 100" aria-hidden>
                <circle cx="50" cy="50" r="42" className={b.track} />
                <circle
                  cx="50"
                  cy="50"
                  r="42"
                  className={b.arc}
                  pathLength={100}
                  style={{ strokeDasharray: `${Math.min(100, con.total)} 100` }}
                />
              </svg>
              <b>{Math.round(con.total)}</b>
              <span>SSWXCon · {con.band.label}</span>
            </div>
          )}
          <div className={b.qr}>
            <svg viewBox="-2 -2 37 37" aria-hidden>
              <rect x="-2" y="-2" width="37" height="37" fill="#fff" />
              {RADAR_QR.map((row, y) =>
                [...row].map((c, x) =>
                  c === "1" ? (
                    <rect
                      key={`${x}-${y}`}
                      x={x}
                      y={y}
                      width="1.02"
                      height="1.02"
                      fill="#000"
                    />
                  ) : null,
                ),
              )}
            </svg>
            <span>Live radar</span>
          </div>
        </aside>
      ) : layout === "radar" && con ? (
        <div className={b.mini} style={{ ["--c" as string]: con.band.color }}>
          <b>{Math.round(con.total)}</b>
          <span>SSWXCon</span>
        </div>
      ) : null}

      <div className={b.ticker}>
        <span className={b.tlabel}>
          {severe.length ? `${severe.length} WARNINGS` : "ALL CLEAR"}
        </span>
        {t ? (
          <span
            className={b.item}
            key={t.id + k}
            style={{ ["--c" as string]: t.color ?? red }}
          >
            <i />
            <b>{short(t.event)}</b> {counties(t.area, 4)}
            {t.states?.length ? `, ${t.states.slice(0, 3).join(" ")}` : ""}
            <em>
              {new Date(t.sent).toLocaleTimeString(undefined, {
                hour: "numeric",
                minute: "2-digit",
              })}
            </em>
          </span>
        ) : (
          <span className={b.item}>
            No severe warnings in effect right now.
          </span>
        )}
      </div>
    </div>
  );
}
