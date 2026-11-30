"use client";

import { useEffect, useMemo } from "react";
import { CONUS, useFeed, useMapScene, useScene } from "../core";
import { LegendCard, type Swatch } from "./kit";
import s from "./Scenes.module.css";

type FC = {
  type: "FeatureCollection";
  features: { properties: Record<string, unknown> }[];
};
type Norm = { legend: Swatch[]; data: FC; lit: Set<string> };

const USDM = [
  "Abnormally dry",
  "Moderate drought",
  "Severe drought",
  "Extreme drought",
  "Exceptional drought",
];

/** Where each area screen reads from, normalized to colored features and a legend. */
function source(src: string): { url: string; norm: (j: unknown) => Norm } {
  const fc = (j: unknown) => j as FC;
  if (src.startsWith("layer:"))
    return {
      url: `/api/tv/layer?p=${src.slice(6)}`,
      norm: (j) => {
        const o = j as { legend: Swatch[]; data: FC };
        const present = new Set(
          o.data.features.map((f) => String(f.properties.fill).toLowerCase()),
        );
        return {
          legend: o.legend,
          data: o.data,
          lit: new Set(
            o.legend
              .filter((l) => present.has(l.color.toLowerCase()))
              .map((l) => l.label),
          ),
        };
      },
    };
  if (src === "hazards")
    return {
      url: "/api/hazards/map?layer=cpc",
      norm: (j) => {
        const d = fc(j);
        const seen = new Map<string, string>();
        for (const f of d.features)
          seen.set(String(f.properties.label), String(f.properties.color));
        d.features.forEach((f) => (f.properties.fill = f.properties.color));
        const legend = [...seen].map(([label, color]) => ({ label, color }));
        return { legend, data: d, lit: new Set(seen.keys()) };
      },
    };
  if (src === "usdm")
    return {
      url: "/api/hazards/map?layer=usdm",
      norm: (j) => {
        const d = fc(j);
        const col = new Map<number, string>();
        d.features.forEach((f) => {
          f.properties.fill = f.properties.color;
          col.set(Number(f.properties.dm), String(f.properties.color));
        });
        const legend = USDM.map((label, i) => ({
          label: `D${i} ${label}`,
          color: col.get(i) ?? "#555",
        }));
        return {
          legend,
          data: d,
          lit: new Set(legend.filter((_, i) => col.has(i)).map((l) => l.label)),
        };
      },
    };
  const ero = /^ero:(\d)$/.exec(src);
  return {
    url: `/api/flood/map?day=${ero?.[1] ?? 1}`,
    norm: (j) => {
      const d = fc(j);
      const seen = new Map<number, Swatch>();
      d.features.forEach((f) => {
        f.properties.fill = f.properties.color;
        f.properties.i = Number(f.properties.dn);
        seen.set(Number(f.properties.dn), {
          label: `${f.properties.label} (${f.properties.odds})`,
          color: String(f.properties.color),
        });
      });
      const legend = [...seen].sort((a, b) => a[0] - b[0]).map((x) => x[1]);
      return { legend, data: d, lit: new Set(legend.map((l) => l.label)) };
    },
  };
}

/** Any national area map (CPC outlooks, drought, hazards, excessive rainfall) on the 3D map. */
export default function Areas() {
  const ctx = useScene();
  const src = String(ctx.opt.src ?? "hazards");
  const { url, norm } = useMemo(() => source(src), [src]);
  const { data: raw, failed } = useFeed<unknown>(url, 900_000);
  const n = useMemo(() => (raw ? norm(raw) : null), [raw, norm]);

  useMapScene(
    (kit) => {
      if (!n) return;
      kit.src("tva", { type: "geojson", data: n.data });
      kit.layer({
        id: "tva-f",
        type: "fill",
        source: "tva",
        paint: { "fill-color": ["get", "fill"], "fill-opacity": 0.55 },
      });
      kit.layer({
        id: "tva-g",
        type: "line",
        source: "tva",
        paint: {
          "line-color": ["get", "fill"],
          "line-width": 8,
          "line-blur": 6,
          "line-opacity": 0.45,
        },
      });
      kit.layer({
        id: "tva-l",
        type: "line",
        source: "tva",
        paint: { "line-color": ["get", "fill"], "line-width": 1.2 },
      });
      const us = kit.fit(
        CONUS,
        ctx.portrait ? { bottom: 0.32 } : { right: 0.3 },
      );
      kit.shot(
        { ...us, pitch: 0 },
        {
          ...us,
          zoom: us.zoom + 0.22,
          pitch: ctx.tier === "high" ? 34 : 20,
          bearing: -5,
        },
      );
      ctx.done();
    },
    [n],
  );
  useEffect(() => {
    if (failed) ctx.done();
    // ctx.done is stable for this scene
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [failed]);

  if (failed && !n)
    return <p className={s.note}>This map isn&apos;t answering right now</p>;
  if (!n) return null;
  return (
    <>
      {n.data.features.length === 0 && (
        <p className={s.note}>
          Nothing outlined
          <small>No areas are drawn on this map right now.</small>
        </p>
      )}
      <LegendCard
        title={String(ctx.opt.legend ?? "Legend")}
        items={n.legend}
        lit={n.lit}
      />
    </>
  );
}
