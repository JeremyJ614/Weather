"use client";

import { useEffect, useMemo, useState } from "react";
import { pick } from "@/lib/colors/pick";
import { colorOf } from "@/lib/warnings/style";
import { CONUS, feed, useColors, useMapScene, useScene } from "../core";
import { LegendCard, polyFeature } from "./kit";

type Poly = { d: string; kind: "TO" | "SV" | "FF"; tier: number; date: string };
const NAME = {
  TO: "Tornado Warning",
  SV: "Severe Thunderstorm Warning",
  FF: "Flash Flood Warning",
} as const;

/** Every tornado, severe thunderstorm and flash flood warning of the last 7, 30 or 60 days. */
export default function WarnHistory() {
  const ctx = useScene();
  const colors = useColors();
  const warnColor = (k: keyof typeof NAME) =>
    pick(colors, `warn:${NAME[k]}`, colorOf(NAME[k]));
  const days = Number(ctx.opt.days ?? 7);
  const [polys, setPolys] = useState<Poly[] | null>(null);
  useEffect(() => {
    let live = true;
    const urls = [`/api/history/warnings?days=${Math.min(30, days)}`];
    if (days > 30) {
      const months = new Set<string>();
      for (let d = 31; d <= days; d += 10)
        months.add(new Date(Date.now() - d * 864e5).toISOString().slice(0, 7));
      months.add(new Date(Date.now() - days * 864e5).toISOString().slice(0, 7));
      for (const m of months) urls.push(`/api/history/warnings?month=${m}`);
    }
    Promise.all(
      urls.map((u) =>
        feed<{ polys: Poly[] }>(u, 1_800_000).catch(() => ({ polys: [] })),
      ),
    )
      .then((all) => {
        if (!live) return;
        const from = new Date(Date.now() - days * 864e5)
          .toISOString()
          .slice(0, 10);
        const seen = new Set<string>();
        const out: Poly[] = [];
        for (const r of all)
          for (const p of r.polys) {
            const k = p.d.slice(0, 40) + p.date;
            if (p.date < from || seen.has(k)) continue;
            seen.add(k);
            out.push(p);
          }
        setPolys(out);
      })
      .catch(() => live && setPolys([]));
    return () => {
      live = false;
    };
  }, [days]);

  const allow = ctx.settings.warnTypes;
  const shown = useMemo(
    () =>
      (polys ?? []).filter(
        (p) => !allow.length || allow.includes(NAME[p.kind]),
      ),
    [polys, allow],
  );
  const counts = useMemo(() => {
    const c = { TO: 0, SV: 0, FF: 0 };
    for (const p of shown) c[p.kind]++;
    return c;
  }, [shown]);

  useMapScene(
    (kit) => {
      if (!polys) return;
      const order = { FF: 0, SV: 1, TO: 2 };
      kit.src("tvh", {
        type: "geojson",
        data: {
          type: "FeatureCollection",
          features: shown.map((p) =>
            polyFeature(p.d, {
              c: warnColor(p.kind),
              r: order[p.kind] * 4 + p.tier,
            }),
          ),
        },
      });
      kit.layer({
        id: "tvh-f",
        type: "fill",
        source: "tvh",
        layout: { "fill-sort-key": ["get", "r"] },
        paint: { "fill-color": ["get", "c"], "fill-opacity": 0.22 },
      });
      kit.layer({
        id: "tvh-l",
        type: "line",
        source: "tvh",
        layout: { "line-sort-key": ["get", "r"] },
        paint: {
          "line-color": ["get", "c"],
          "line-width": 0.9,
          "line-opacity": 0.9,
        },
      });
      const us = kit.fit(
        CONUS,
        ctx.portrait ? { bottom: 0.32 } : { right: 0.3 },
      );
      kit.shot(us, {
        ...us,
        zoom: us.zoom + 0.25,
        pitch: ctx.tier === "high" ? 36 : 20,
        bearing: 5,
      });
      ctx.done();
      ctx.title({
        title: `${shown.length.toLocaleString()} Warnings, Last ${days} Days`,
      });
    },
    [shown],
  );

  if (!polys) return null;
  return (
    <LegendCard
      title={`Warnings · last ${days} days`}
      items={(["TO", "SV", "FF"] as const)
        .filter((k) => !allow.length || allow.includes(NAME[k]))
        .map((k) => ({
          label: `${NAME[k].replace(" Warning", "")} · ${counts[k].toLocaleString()}`,
          color: warnColor(k),
        }))}
      foot="Iowa Environmental Mesonet warning archive"
    />
  );
}
