"use client";

import { useMemo } from "react";
import { EF_COLORS } from "@/lib/colors/ef";
import { pick } from "@/lib/colors/pick";
import { tvc } from "@/lib/tv/colors";
import { CONUS, useColors, useFeed, useMapScene, useScene } from "../core";
import { LegendCard, lineFeature } from "./kit";

type Track = {
  d: string;
  ef: string;
  date: string;
  st: string;
  miles: number;
  deaths: number;
};

const ORDER = ["EFU", "EF0", "EF1", "EF2", "EF3", "EF4", "EF5"];

/** Tornado tracks (this year, the last 30 or 7 days), glowing by EF rating. */
export default function Tracks() {
  const ctx = useScene();
  const colors = useColors();
  const span = String(ctx.opt.span ?? "year");
  const url =
    span === "year"
      ? `/api/history/tornadoes?year=${new Date().getFullYear()}`
      : `/api/history/tornadoes?days=${span}`;
  const { data } = useFeed<{ tracks: Track[]; end?: string }>(url, 1_800_000);
  const tracks = useMemo(() => {
    if (!data) return [];
    if (span !== "7") return data.tracks;
    const end =
      Date.parse(data.end ?? "") || Date.parse(data.tracks.at(-1)?.date ?? "");
    const from = new Date(end - 7 * 864e5).toISOString().slice(0, 10);
    return data.tracks.filter((x) => x.date >= from);
  }, [data, span]);
  const counts = useMemo(() => {
    const c = new Map<string, number>();
    for (const x of tracks) c.set(x.ef, (c.get(x.ef) ?? 0) + 1);
    return c;
  }, [tracks]);

  useMapScene(
    (kit) => {
      if (!data) return;
      const fc = {
        type: "FeatureCollection",
        features: tracks.map((x) =>
          lineFeature(x.d, {
            c: pick(colors, `ef:${x.ef}`, EF_COLORS[x.ef] ?? "#ffffff"),
            r: ORDER.indexOf(x.ef),
          }),
        ),
      };
      kit.src("tvt", { type: "geojson", data: fc });
      kit.layer({
        id: "tvt-g",
        type: "line",
        source: "tvt",
        layout: {
          "line-cap": "round",
          "line-join": "round",
          "line-sort-key": ["get", "r"],
        },
        paint: {
          "line-color": ["get", "c"],
          "line-width": ["+", 3, ["*", ["get", "r"], 1.6]],
          "line-blur": 4,
          "line-opacity": 0.55,
        },
      });
      kit.layer({
        id: "tvt-l",
        type: "line",
        source: "tvt",
        layout: {
          "line-cap": "round",
          "line-join": "round",
          "line-sort-key": ["get", "r"],
        },
        paint: {
          "line-color": ["get", "c"],
          "line-width": ["+", 1.2, ["*", ["get", "r"], 0.5]],
        },
      });
      const us = kit.fit(
        CONUS,
        ctx.portrait ? { bottom: 0.32 } : { right: 0.3 },
      );
      kit.shot(
        { ...us },
        {
          ...us,
          center: [us.center[0] + 2, us.center[1] - 1],
          zoom: us.zoom + 0.35,
          pitch: ctx.tier === "high" ? 40 : 22,
          bearing: -6,
        },
      );
      ctx.done();
      ctx.title({
        title:
          span === "year"
            ? `${tracks.length.toLocaleString()} Surveyed Tornadoes in ${new Date().getFullYear()}`
            : `${tracks.length} Surveyed Tornadoes, Last ${span} Days`,
      });
    },
    [tracks, colors],
  );

  if (!data) return null;
  const items = ORDER.filter((k) => counts.has(k)).map((k) => ({
    label: `${k} · ${counts.get(k)}`,
    color: pick(colors, `ef:${k}`, EF_COLORS[k]),
  }));
  return (
    <LegendCard
      title="Tornado tracks by rating"
      items={
        items.length
          ? items
          : [
              {
                label: "No tornadoes in this window",
                color: tvc(colors, "tv:muted"),
              },
            ]
      }
      foot="NWS damage surveys: every tornado a survey has mapped so far"
    />
  );
}
