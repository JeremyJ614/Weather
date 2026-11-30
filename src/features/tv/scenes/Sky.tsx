"use client";

import { useMemo } from "react";
import { pick } from "@/lib/colors/pick";
import { AURORA_RAMP } from "@/lib/aurora/style";
import { SKY_BANDS } from "@/lib/sky/score";
import type { SkyGrid } from "@/lib/sky/gridCore";
import { project } from "@/lib/map/usAlbers";
import { useColors, useFeed, useMapScene, useScene } from "../core";
import { LegendCard } from "./kit";

type Ovation = { w: number; h: number; grid: number[]; forecast: string };
const SECTOR = { lat0: 30, lat1: 85, lon0: -170, lon1: -50 };
type Stop = { at: number; rgb: number[] };
const hex = (c: string) => {
  const n = parseInt(c.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const merc = (lat: number) =>
  Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));

/** A lat/lon field painted in Mercator rows, ready to lay over the map as an image source. */
function field(
  box: { lat0: number; lat1: number; lon0: number; lon1: number },
  W: number,
  H: number,
  sample: (lat: number, lon: number) => number | null,
  stops: Stop[],
  alpha: (v: number) => number,
) {
  const cv = document.createElement("canvas");
  cv.width = W;
  cv.height = H;
  const g = cv.getContext("2d");
  if (!g) return null;
  const img = g.createImageData(W, H);
  const top = merc(box.lat1);
  const bot = merc(box.lat0);
  for (let py = 0; py < H; py++) {
    const lat =
      (Math.atan(Math.sinh(top + ((py + 0.5) / H) * (bot - top))) * 180) /
      Math.PI;
    for (let px = 0; px < W; px++) {
      const lon = box.lon0 + ((px + 0.5) / W) * (box.lon1 - box.lon0);
      const v = sample(lat, lon);
      if (v == null || alpha(v) <= 0) continue;
      let i = 1;
      while (i < stops.length - 1 && v > stops[i].at) i++;
      const a = stops[i - 1];
      const b = stops[i];
      const f = Math.max(0, Math.min(1, (v - a.at) / (b.at - a.at || 1)));
      const o = (py * W + px) * 4;
      for (let k = 0; k < 3; k++)
        img.data[o + k] = Math.round(a.rgb[k] + (b.rgb[k] - a.rgb[k]) * f);
      img.data[o + 3] = alpha(v);
    }
  }
  g.putImageData(img, 0, 0);
  return {
    url: cv.toDataURL("image/png"),
    coordinates: [
      [box.lon0, box.lat1],
      [box.lon1, box.lat1],
      [box.lon1, box.lat0],
      [box.lon0, box.lat0],
    ],
  };
}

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
      const at = (gy: number, gx: number) =>
        o.grid[
          Math.max(0, Math.min(o.h - 1, gy)) * o.w +
            Math.max(0, Math.min(o.w - 1, gx))
        ];
      const img = field(
        SECTOR,
        o.w * 4,
        420,
        (lat, lon) => {
          const fy = lat - SECTOR.lat0;
          const fx =
            ((lon - SECTOR.lon0) / (SECTOR.lon1 - SECTOR.lon0)) * (o.w - 1);
          const y0 = Math.floor(fy);
          const x0 = Math.floor(fx);
          const ty = fy - y0;
          const tx = fx - x0;
          return (
            at(y0, x0) * (1 - ty) * (1 - tx) +
            at(y0, x0 + 1) * (1 - ty) * tx +
            at(y0 + 1, x0) * ty * (1 - tx) +
            at(y0 + 1, x0 + 1) * ty * tx
          );
        },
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
