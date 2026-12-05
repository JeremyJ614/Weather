"use client";

import { useEffect } from "react";
import { pick } from "@/lib/colors/pick";
import { lit } from "@/lib/colors/lit";
import { CONUS, useColors, useFeed, useMapScene, useScene } from "../core";
import { polyFeature, pathRings } from "./kit";
import t from "../Tv.module.css";
import s from "./Scenes.module.css";
import b from "./Live.module.css";

type Md = {
  id: string;
  num: number;
  concerning: string;
  issue: string;
  expire: string;
  areas: string | null;
  prob: number | null;
  summary: string | null;
  read?: string;
  hazards: ("tornado" | "hail" | "wind")[];
  d: string;
};

const until = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
    timeZone: "America/Chicago",
  });

/** Watch likely (40% and up) gets its own color; the rest share the MD outline color. */
const hot = (m: Md) => (m.prob ?? 0) >= 40;

/**
 * Mesoscale Discussions (Fix list #44 B1): SPC's active discussions (or the last ones, labeled,
 * when none are active). Look "map" (A): numbered outlines and a legend card. Look "cards" (B):
 * the map with a card per discussion: what it's about, the watch chance and the summary.
 */
export default function Mds() {
  const ctx = useScene();
  const colors = useColors();
  const look = ctx.opt.look === "cards" ? "cards" : "map";
  const { data } = useFeed<{ active: boolean; mds: Md[] }>(
    "/api/spc/md",
    120_000,
  );
  const mds = (data?.mds ?? []).slice(0, data?.active ? 8 : 3);
  const cBase = pick(colors, "tv:md", "#5ac8fa");
  const cHot = pick(colors, "tv:md:watch", "#ff7a3d");
  const colorOf = (m: Md) => (hot(m) ? cHot : cBase);

  useEffect(() => {
    if (!data) return;
    ctx.title({
      title: data.active
        ? `${mds.length} Active Mesoscale Discussion${mds.length === 1 ? "" : "s"}`
        : "No Active Mesoscale Discussions",
      ...(data.active
        ? {}
        : { sub: "Showing the most recent ones from the last 3 days" }),
    });
    // ctx.title is stable for this scene
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  useMapScene(
    (kit) => {
      if (!data) return;
      const feats = mds.map((m) =>
        polyFeature(m.d, { c: colorOf(m), n: String(m.num) }),
      );
      kit.src("tvmd", {
        type: "geojson",
        data: { type: "FeatureCollection", features: feats },
      });
      kit.layer({
        id: "tvmd-f",
        type: "fill",
        source: "tvmd",
        paint: {
          "fill-color": ["get", "c"],
          "fill-opacity": data.active ? 0.18 : 0.08,
        },
      });
      kit.layer({
        id: "tvmd-g",
        type: "line",
        source: "tvmd",
        paint: {
          "line-color": ["get", "c"],
          "line-width": 10,
          "line-blur": 8,
          "line-opacity": 0.5,
        },
      });
      kit.layer({
        id: "tvmd-l",
        type: "line",
        source: "tvmd",
        paint: {
          "line-color": ["get", "c"],
          "line-width": 2.2,
          ...(data.active ? {} : { "line-dasharray": [2, 2] }),
        },
      });
      kit.layer({
        id: "tvmd-n",
        type: "symbol",
        source: "tvmd",
        layout: {
          "text-field": ["concat", "MD ", ["get", "n"]],
          "text-size": 15,
          "text-font": ["Noto Sans Bold"],
          "symbol-placement": "point",
        },
        paint: {
          "text-color": ["get", "c"],
          "text-halo-color": pick(colors, "tv:ink", "#04060c"),
          "text-halo-width": 2,
        },
      });
      const pts = mds.flatMap((m) => pathRings(m.d).flat());
      const box: [number, number, number, number] = pts.length
        ? [
            Math.min(...pts.map((p) => p[0])) - 2.5,
            Math.min(...pts.map((p) => p[1])) - 2,
            Math.max(...pts.map((p) => p[0])) + 2.5,
            Math.max(...pts.map((p) => p[1])) + 2,
          ]
        : CONUS;
      const pad = ctx.portrait
        ? { bottom: look === "cards" ? 0.5 : 0.34 }
        : { right: look === "cards" ? 0.4 : 0.32 };
      const cam = kit.fit(box, pad);
      kit.shot(
        { ...cam, zoom: cam.zoom - 0.35, pitch: 10 },
        { ...cam, pitch: ctx.tier === "high" ? 40 : 22, bearing: -8 },
      );
      ctx.done();
    },
    [data, colors, look],
  );

  if (!data) return null;
  if (look === "map")
    return (
      <div className={`${t.card} ${s.legend}`}>
        <div className={t.cardHead}>
          {data.active ? "Mesoscale discussions" : "Most recent discussions"}
        </div>
        <div className={s.list}>
          {mds.slice(0, ctx.portrait ? 4 : 6).map((m, i) => (
            <div
              key={m.id}
              className={s.item}
              style={{
                ["--c" as string]: colorOf(m),
                ["--t" as string]: lit(colorOf(m)),
                animationDelay: `${0.3 + i * 0.07}s`,
              }}
            >
              <i />
              <span>
                <b>MD {m.num}</b>
                <small>{m.concerning || m.areas}</small>
              </span>
              <em>{m.prob !== null ? `${m.prob}%` : "—"}</em>
            </div>
          ))}
          {mds.length === 0 && (
            <small className={b.muted}>SPC has no recent discussions.</small>
          )}
        </div>
        <div className={`${s.chips} ${b.gap}`}>
          <span className={t.chip} style={{ ["--c" as string]: cHot }}>
            Watch likely (40%+)
          </span>
          <span className={t.chip} style={{ ["--c" as string]: cBase }}>
            Discussion
          </span>
        </div>
      </div>
    );

  return (
    <div className={`${t.card} ${b.board}`}>
      <div className={t.cardHead}>
        {data.active ? "What SPC is watching" : "Most recent discussions"}
      </div>
      {mds.slice(0, ctx.portrait ? 2 : 3).map((m, i) => (
        <article
          key={m.id}
          className={b.md}
          style={{
            ["--c" as string]: colorOf(m),
            animationDelay: `${0.25 + i * 0.1}s`,
          }}
        >
          <header>
            <b>MD {m.num}</b>
            <span>until {until(m.expire)}</span>
          </header>
          <small>{m.concerning}</small>
          {(m.summary || m.read) && <p>{m.summary ?? m.read}</p>}
          {m.prob !== null && (
            <>
              <small>Chance of a watch: {m.prob}%</small>
              <div
                className={b.meter}
                style={{ ["--p" as string]: m.prob / 100 }}
              >
                <i />
              </div>
            </>
          )}
        </article>
      ))}
      {mds.length === 0 && (
        <small className={b.muted}>SPC has no recent discussions.</small>
      )}
    </div>
  );
}
