"use client";

import { useMemo } from "react";
import { pick } from "@/lib/colors/pick";
import { AURORA_RAMP } from "@/lib/aurora/style";
import { SKY_BANDS } from "@/lib/sky/score";
import type { SkyGrid } from "@/lib/sky/gridCore";
import { project } from "@/lib/map/usAlbers";
import { useColors, useFeed, useMapScene, useScene } from "../core";
import { LegendCard } from "./kit";
import {
  AURORA_SECTOR as SECTOR,
  field,
  hex,
  ovationSampler,
  type Stop,
} from "./video/field";

type Ovation = { w: number; h: number; grid: number[]; forecast: string };

/** Aurora Center's live oval, Star Gazing's best dark hours tonight, or both on one map. */
export default function Sky() {
  const ctx = useScene();
  const colors = useColors();
  const mode = String(ctx.opt.mode ?? "aurora");
  const aurora = mode !== "stars";
  const stars = mode !== "aurora";
  const { data: a } = useFeed<{ ovation: Ovation | null }>(
    aurora ? "/api/aurora/now" : null,
    600_000,
  );
  const { data: sky } = useFeed<SkyGrid>(
    stars ? "/api/sky/grid" : null,
    1_800_000,
  );
  const { data: base } = useFeed<{ nation: string }>(
    stars ? "/api/maps/base" : null,
    86_400_000,
  );
  const aRamp = AURORA_RAMP.map((r) => ({
    ...r,
    color: pick(colors, `aurora:${r.key}`, r.color),
  }));
  const sBands = [...SKY_BANDS].map((b) => ({
    ...b,
    color: pick(colors, `sky:${b.key}`, b.color),
  }));

  const ready = (!aurora || a) && (!stars || (sky && base));
  const layers = useMemo(() => {
    if (!ready) return null;
    const out: { id: string; img: NonNullable<ReturnType<typeof field>> }[] =
      [];
    const o = a?.ovation;
    if (aurora && o) {
      const img = field(
        SECTOR,
        o.w * 4,
        420,
        ovationSampler(o),
        aRamp.map((r) => ({ at: r.at, rgb: hex(r.color) })),
        (v) => (v < 2 ? 0 : Math.round(Math.min(225, v * 9))),
      );
      if (img) out.push({ id: "tvk-aur", img });
    }
    if (stars && sky?.t0 && base) {
      // Land only: a mask of the nation on our Albers canvas.
      const mc = document.createElement("canvas");
      mc.width = 975;
      mc.height = 610;
      const mg = mc.getContext("2d", { willReadFrequently: true })!;
      mg.fillStyle = "#fff";
      mg.fill(new Path2D(base.nation));
      const mask = mg.getImageData(0, 0, 975, 610).data;
      const land = (lat: number, lon: number) => {
        const p = project(lon, lat);
        const x = Math.round(p.x);
        const y = Math.round(p.y);
        return (
          x >= 0 &&
          y >= 0 &&
          x < 975 &&
          y < 610 &&
          mask[(y * 975 + x) * 4 + 3] > 0
        );
      };
      const { lats, lons } = sky;
      const n = lons.length;
      const val = (i: number, j: number) => sky.tonight[i * n + j];
      const box = {
        lat0: lats[0],
        lat1: lats[lats.length - 1],
        lon0: lons[0],
        lon1: lons[n - 1],
      };
      const stops: Stop[] = [...sBands]
        .reverse()
        .map((b) => ({ at: b.min as number, rgb: hex(b.color) }));
      stops.push({ at: 100, rgb: hex(sBands[0].color) });
      const img = field(
        box,
        360,
        220,
        (lat, lon) => {
          if (!land(lat, lon)) return null;
          const fi =
            ((lat - box.lat0) / (box.lat1 - box.lat0)) * (lats.length - 1);
          const fj = ((lon - box.lon0) / (box.lon1 - box.lon0)) * (n - 1);
          const i0 = Math.max(0, Math.min(lats.length - 2, Math.floor(fi)));
          const j0 = Math.max(0, Math.min(n - 2, Math.floor(fj)));
          const ti = fi - i0;
          const tj = fj - j0;
          const q = [
            val(i0, j0),
            val(i0, j0 + 1),
            val(i0 + 1, j0),
            val(i0 + 1, j0 + 1),
          ];
          if (q.some((x) => x == null)) return null;
          const [v00, v01, v10, v11] = q as number[];
          return (
            v00 * (1 - ti) * (1 - tj) +
            v01 * (1 - ti) * tj +
            v10 * ti * (1 - tj) +
            v11 * ti * tj
          );
        },
        stops,
        (v) => (v < 5 ? 0 : 150),
      );
      if (img) out.push({ id: "tvk-sky", img });
    }
    return out;
    // Colors are read with the data.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, a, sky]);

  useMapScene(
    (kit) => {
      if (!layers) return;
      for (const l of layers) {
        kit.src(l.id, {
          type: "image",
          url: l.img.url,
          coordinates: l.img.coordinates,
        });
        kit.layer({
          id: l.id,
          type: "raster",
          source: l.id,
          paint: { "raster-opacity": 0.9, "raster-fade-duration": 0 },
        });
      }
      const cam =
        mode === "aurora"
          ? {
              center: [-100, 50] as [number, number],
              zoom: ctx.portrait ? 1.9 : 2.6,
              pitch: ctx.tier === "low" ? 0 : 45,
              bearing: -6,
            }
          : mode === "stars"
            ? kit.fit(
                [-124.8, 24.4, -66.9, 49.4],
                ctx.portrait ? { bottom: 0.32 } : { right: 0.3 },
              )
            : {
                center: [-98, 46] as [number, number],
                zoom: ctx.portrait ? 2 : 2.75,
                pitch: ctx.tier === "low" ? 0 : 35,
                bearing: -4,
              };
      kit.shot(cam, {
        ...cam,
        zoom: cam.zoom + 0.25,
        bearing: (cam.bearing ?? 0) + 6,
      });
      ctx.done();
    },
    [layers],
  );

  const items = [
    ...(aurora
      ? aRamp.map((r) => ({ label: `Aurora ${r.label}`, color: r.color }))
      : []),
    ...(stars
      ? sBands
          .filter((b) => b.key !== "none")
          .map((b) => ({ label: `Stars: ${b.label}`, color: b.color }))
      : []),
  ];
  return (
    <LegendCard
      title={
        mode === "aurora"
          ? "Aurora oval (NOAA OVATION)"
          : mode === "stars"
            ? "Stargazing tonight · best dark hours"
            : "Aurora and stargazing tonight"
      }
      items={items}
      foot={
        a?.ovation
          ? `Oval forecast for ${new Date(a.ovation.forecast).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`
          : undefined
      }
    />
  );
}
