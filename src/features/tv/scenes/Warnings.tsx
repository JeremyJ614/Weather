"use client";

import { lit } from "@/lib/colors/lit";
import { useEffect, useMemo } from "react";
import { isMarine } from "@/lib/warnings/style";
import { tvc } from "@/lib/tv/colors";
import { CONUS, useColors, useFeed, useMapScene, useScene } from "../core";
import t from "../Tv.module.css";
import s from "./Scenes.module.css";

type W = {
  event: string;
  area: string;
  states?: string[];
  color?: string;
  rank?: number;
};

/** Every land warning in effect, on the map and in a legend card with counts and where they are. */
export default function Warnings() {
  const ctx = useScene();
  const colors = useColors();
  // `all`: watches, warnings and advisories (Jay's Social Corner), else land warnings.
  const all = ctx.opt.all === 1 || ctx.opt.all === "1";
  const { data: geo } = useFeed<object>(
    `/api/maps/geo?k=${all ? "alerts" : "warnings"}`,
    120_000,
  );
  const { data: list } = useFeed<{ items: W[] }>("/api/warnings", 120_000);
  const groups = useMemo(() => {
    const m = new Map<
      string,
      {
        event: string;
        color: string;
        n: number;
        rank: number;
        states: Map<string, number>;
      }
    >();
    for (const w of list?.items ?? []) {
      if (
        isMarine(w.event) ||
        !(all ? /Warning|Emergency|Watch|Advisory/ : /Warning|Emergency/).test(
          w.event,
        )
      )
        continue;
      const g = m.get(w.event) ?? {
        event: w.event,
        color: w.color ?? tvc(colors, "tv:alert"),
        n: 0,
        rank: w.rank ?? 0,
        states: new Map(),
      };
      g.n++;
      for (const st of w.states ?? [])
        g.states.set(st, (g.states.get(st) ?? 0) + 1);
      m.set(w.event, g);
    }
    return [...m.values()].sort((a, b) => a.rank - b.rank || b.n - a.n);
  }, [list, colors, all]);
  const total = groups.reduce((a, g) => a + g.n, 0);

  useEffect(() => {
    if (list)
      ctx.title({
        title: total
          ? `${total} Active ${all ? "Alerts" : "Warnings"}`
          : `No Active ${all ? "Alerts" : "Warnings"}`,
      });
    // ctx.title is stable for this scene
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list, total]);

  useMapScene(
    (kit) => {
      if (!geo) return;
      kit.src("tvw", { type: "geojson", data: geo });
      kit.layer({
        id: "tvw-f",
        type: "fill",
        source: "tvw",
        paint: { "fill-color": ["get", "fill"], "fill-opacity": 0.32 },
      });
      kit.layer({
        id: "tvw-g",
        type: "line",
        source: "tvw",
        paint: {
          "line-color": ["get", "fill"],
          "line-width": 9,
          "line-blur": 7,
          "line-opacity": 0.55,
        },
      });
      kit.layer({
        id: "tvw-l",
        type: "line",
        source: "tvw",
        paint: { "line-color": ["get", "fill"], "line-width": 1.8 },
      });
      const us = kit.fit(
        CONUS,
        ctx.portrait ? { bottom: 0.32 } : { right: 0.3 },
      );
      kit.shot(
        { ...us, pitch: 10, bearing: 6 },
        {
          ...us,
          zoom: us.zoom + 0.25,
          pitch: ctx.tier === "high" ? 38 : 22,
          bearing: -6,
        },
      );
      ctx.done();
    },
    [geo, all],
  );

  const shown = groups.slice(0, ctx.portrait ? 5 : 7);
  return (
    <div className={`${t.card} ${s.legend}`}>
      <div className={t.cardHead}>
        {all ? "Alert legend" : "Warning legend"}
      </div>
      {!list ? null : groups.length === 0 ? (
        <p style={{ fontSize: "calc(var(--u) * 22)" }}>
          All clear: no land {all ? "alerts" : "warnings"} in effect.
        </p>
      ) : (
        <div className={s.list}>
          {shown.map((g, i) => {
            const where = [...g.states.entries()]
              .sort((a, b) => b[1] - a[1])
              .map((x) => x[0]);
            return (
              <div
                key={g.event}
                className={s.item}
                style={{
                  ["--c" as string]: g.color,
                  ["--t" as string]: lit(g.color),
                  animationDelay: `${0.3 + i * 0.08}s`,
                }}
              >
                <i />
                <span>
                  <b>{g.event.replace(/ Warning$/, "")}</b>
                  <small>
                    {where.slice(0, 6).join(" · ") +
                      (where.length > 6 ? ` +${where.length - 6}` : "")}
                  </small>
                </span>
                <em>{g.n}</em>
              </div>
            );
          })}
          {groups.length > shown.length && (
            <small style={{ fontSize: "calc(var(--u) * 16)", opacity: 0.7 }}>
              +{groups.length - shown.length} more warning types
            </small>
          )}
        </div>
      )}
    </div>
  );
}
