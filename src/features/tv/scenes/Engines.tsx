"use client";

import { useEffect, useMemo, useState } from "react";
import { pick } from "@/lib/colors/pick";
import { FIELD_BANDS, OUTDOOR_BANDS, OUTMAP_BANDS } from "@/lib/engines/colors";
import { unpackAreas, type Packed } from "@/lib/engines/pack";
import type { Areas } from "@/lib/engines/areas";
import { tvc } from "@/lib/tv/colors";
import { CONUS, feed, useColors, useMapScene, useScene } from "../core";
import { LegendCard } from "./kit";

/** An engine shown on the TV: where its map comes from and how it's named and colored. */
type Spec = { key: string; name: string; sub: string };
export const ENGINE_SPECS: Spec[] = [
  {
    key: "stp",
    name: "Significant Tornado",
    sub: "Where the ingredients for strong tornadoes overlap",
  },
  {
    key: "scp",
    name: "Supercell Composite",
    sub: "Where rotating thunderstorms can thrive",
  },
  {
    key: "llj",
    name: "Nocturnal Low-Level Jet",
    sub: "Tonight's low-level jet, the fuel for storms after dark",
  },
  {
    key: "sunset",
    name: "Sunset & Sunrise",
    sub: "How vivid tonight's sunset and tomorrow's sunrise could be",
  },
  {
    key: "rainbow",
    name: "Rainbow Chance",
    sub: "Where a rainbow could appear in the next hour",
  },
  {
    key: "deer:0",
    name: "Deer Activity · Day 1",
    sub: "How active deer should be today",
  },
  {
    key: "deer:1",
    name: "Deer Activity · Day 2",
    sub: "How active deer should be tomorrow",
  },
  {
    key: "fish:0",
    name: "Fishing Bite · Day 1",
    sub: "How well fish should bite today, all species",
  },
  {
    key: "dcp",
    name: "Derecho Composite",
    sub: "Where long-lived damaging wind storms can organize",
  },
  {
    key: "ltg",
    name: "Lightning Surge",
    sub: "Where lightning should ramp up",
  },
  {
    key: "nst",
    name: "Non-Supercell Tornado",
    sub: "Landspout and boundary tornado ingredients",
  },
  {
    key: "bound",
    name: "Boundary Collisions",
    sub: "Where boundaries meet and storms can fire",
  },
  {
    key: "blizz",
    name: "Blizzard",
    sub: "How long blizzard conditions could last",
  },
  {
    key: "first",
    name: "First Storms",
    sub: "Where the first storms of the day should form",
  },
  {
    key: "rwrap",
    name: "Rain-Wrap",
    sub: "How hidden tornadoes could be in rain",
  },
  {
    key: "tctor",
    name: "Hurricane Tornadoes",
    sub: "Tornado risk in landfalling tropical storms",
  },
  {
    key: "pyro",
    name: "PyroCb",
    sub: "Where wildfires could build their own thunderstorms",
  },
];

type Drawn = { areas: Areas; labels: string[]; colors: string[] };
export type EngineDrawn = Drawn;

export async function loadEngine(
  key: string,
  colors: Record<string, string>,
): Promise<Drawn | null> {
  const [id, day] = key.split(":");
  if (id === "deer" || id === "fish") {
    const d = await feed<{ days: { areas: Packed | Areas }[] }>(
      `/api/engines/place?e=${id}`,
      900_000,
    );
    const a = unpackAreas(d.days[Number(day) || 0]?.areas);
    if (!a) return null;
    return {
      areas: a,
      labels: OUTMAP_BANDS.labels,
      colors: OUTMAP_BANDS.colors.map((c, i) =>
        pick(colors, `engine:outmap:${i}`, c),
      ),
    };
  }
  if (id === "rainbow") {
    const d = await feed<{ maps: (Packed | Areas)[] }>(
      "/api/engines/rainbow",
      300_000,
    );
    const a = unpackAreas(d.maps.at(-1));
    if (!a) return null;
    const b = OUTDOOR_BANDS.rainbow;
    return {
      areas: a,
      labels: b.labels,
      colors: b.colors.map((c, i) => pick(colors, `engine:rainbow:${i}`, c)),
    };
  }
  const b = FIELD_BANDS[id as keyof typeof FIELD_BANDS];
  if (!b) return null;
  const d = await feed<{ areas: Packed | Areas }>(
    `/api/engines/field?e=${id}`,
    300_000,
  );
  const a = unpackAreas(d.areas);
  if (!a) return null;
  return {
    areas: a,
    labels: b.labels,
    colors: b.colors.map((c, i) => pick(colors, `engine:${id}:${i}`, c)),
  };
}

/** Weather engines on one map: a single engine, or the owner's list cycling within the screen. */
export default function Engines() {
  const ctx = useScene();
  const colors = useColors();
  const list = useMemo(
    () =>
      String(ctx.opt.e ?? "")
        .split(",")
        .map((k) => ENGINE_SPECS.find((x) => x.key === k))
        .filter((x): x is Spec => !!x),
    [ctx.opt.e],
  );
  const [i, setI] = useState(0);
  const [drawn, setDrawn] = useState<Record<string, Drawn | null>>({});
  const cur = list[i % Math.max(1, list.length)];

  useEffect(() => {
    let live = true;
    for (const sp of list)
      loadEngine(sp.key, colors)
        .then((d) => live && setDrawn((m) => ({ ...m, [sp.key]: d })))
        .catch(() => live && setDrawn((m) => ({ ...m, [sp.key]: null })));
    return () => {
      live = false;
    };
  }, [list, colors]);

  // Several engines share the screen's time.
  useEffect(() => {
    if (list.length < 2) return;
    const t = setInterval(
      () => setI((n) => n + 1),
      Math.max(4000, (ctx.secs * 1000) / list.length),
    );
    return () => clearInterval(t);
  }, [list.length, ctx.secs]);

  useEffect(() => {
    if (cur) ctx.title({ title: cur.name, sub: cur.sub });
    // ctx.title is stable for this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cur]);

  const d = cur ? drawn[cur.key] : undefined;
  useMapScene(
    (kit) => {
      if (d === undefined) return;
      const fc = d
        ? {
            type: "FeatureCollection",
            features: d.areas.features.map((f) => ({
              ...f,
              properties: {
                band: f.properties.band,
                c: d.colors[f.properties.band] ?? "#888",
              },
            })),
          }
        : { type: "FeatureCollection", features: [] };
      kit.src("tvx", { type: "geojson", data: fc });
      kit.layer({
        id: "tvx-f",
        type: "fill",
        source: "tvx",
        paint: { "fill-color": ["get", "c"], "fill-opacity": 0.42 },
      });
      kit.layer({
        id: "tvx-g",
        type: "line",
        source: "tvx",
        paint: {
          "line-color": ["get", "c"],
          "line-width": 9,
          "line-blur": 7,
          "line-opacity": 0.5,
        },
      });
      kit.layer({
        id: "tvx-l",
        type: "line",
        source: "tvx",
        paint: { "line-color": ["get", "c"], "line-width": 1.6 },
      });
      if (i === 0) {
        const us = kit.fit(
          CONUS,
          ctx.portrait ? { bottom: 0.32 } : { right: 0.3 },
        );
        kit.shot(us, {
          ...us,
          zoom: us.zoom + 0.25,
          pitch: ctx.tier === "high" ? 34 : 18,
          bearing: -5,
        });
      }
      ctx.done();
    },
    [d, i],
  );

  if (!cur) return null;
  if (d === null)
    return (
      <LegendCard
        title={cur.name}
        items={[
          {
            label: "This engine has no map right now",
            color: tvc(colors, "tv:muted"),
          },
        ]}
      />
    );
  if (!d) return null;
  const present = new Set(d.areas.features.map((f) => f.properties.band));
  return (
    <LegendCard
      title={cur.name}
      items={d.labels.map((label, k) => ({ label, color: d.colors[k] }))}
      lit={new Set(d.labels.filter((_, k) => present.has(k)))}
      foot={
        present.size
          ? "StormSync Weather Engines"
          : "Nothing outlined right now"
      }
    />
  );
}
