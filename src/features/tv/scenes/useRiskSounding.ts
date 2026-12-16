"use client";

import { useEffect, useState } from "react";
import { analyze, type Level, type Sounding } from "@/lib/soundings/thermo";
import { bboxCenter, feed, useScene } from "../core";

type Station = { id: string; name: string; lat: number; lon: number };
type ModelRes = { station: string; run: string; hours: Sounding[] };
type BalloonRes = { station: Station | null; valid: string; levels: Level[] };
type Spc = {
  top: number;
  data: {
    features: {
      properties: { i: number };
      geometry: { coordinates?: unknown };
    }[];
  };
};
export type Where = { lat: number; lon: number; label: string };
export type Hour = { valid: string; levels: Level[] };

const miles = (
  a: { lat: number; lon: number },
  b: { lat: number; lon: number },
) =>
  Math.hypot(
    (a.lat - b.lat) * 69,
    (a.lon - b.lon) * 69 * Math.cos((a.lat * Math.PI) / 180),
  );

/**
 * The sounding a TV screen shows (shared by "Sounding: Today's Highest Risk", its ad and the
 * explainer video): where (the owner's place for the ad, today's #1 chase target, or the middle
 * of the highest SPC risk), the HRRR run there or the nearest weather balloon, and the hour
 * storms should get going (the first hour mixed layer CAPE reaches 70% of the run's peak).
 */
export function useRiskSounding(o: { ad: boolean; balloon: boolean }) {
  const ctx = useScene();
  const { ad, balloon } = o;
  const [where, setWhere] = useState<Where | null>(null);
  const [hours, setHours] = useState<Hour[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [i, setI] = useState(0);

  useEffect(() => {
    let live = true;
    (async (): Promise<Where> => {
      // The ad, or a video the owner pointed at a place (Location: a place I choose).
      if (ad || ctx.opt.where === "place")
        return {
          lat: Number(ctx.opt.lat ?? 35.47),
          lon: Number(ctx.opt.lon ?? -97.52),
          label: String(ctx.opt.label ?? "Oklahoma City, OK"),
        };
      // Today's #1 chase target sits inside the day's best setup; use it first.
      const chase = await feed<{
        targets: { place: string; lat: number; lon: number }[];
      }>("/api/tv/chase", 900_000).catch(() => null);
      const t1 = chase?.targets[0];
      if (t1)
        return {
          lat: t1.lat,
          lon: t1.lon,
          label: `Chase target #1, ${t1.place}`,
        };
      const spc = await feed<Spc>(
        "/api/tv/spc?day=1&hazard=cat&intensity=0&prob=0",
        600_000,
      ).catch(() => null);
      const best =
        spc?.data.features.filter(
          (f) => f.properties.i === spc.top && spc.top >= 1,
        ) ?? [];
      const pts = best.map((f) => bboxCenter(f.geometry)).filter(Boolean) as [
        number,
        number,
      ][];
      if (!pts.length) return { lat: 35.18, lon: -97.44, label: "Norman, OK" };
      const lon = pts.reduce((a, p) => a + p[0], 0) / pts.length;
      const lat = pts.reduce((a, p) => a + p[1], 0) / pts.length;
      return { lat, lon, label: "Today's highest severe risk" };
    })().then((w) => live && setWhere(w));
    return () => {
      live = false;
    };
    // Once per screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!where) return;
    let live = true;
    (async () => {
      if (balloon) {
        const b = await feed<{ ts: string; stations: Station[] }>(
          "/api/soundings/balloons",
          1_800_000,
        );
        const site = b.stations.reduce((x, y) =>
          miles(where, y) < miles(where, x) ? y : x,
        );
        const r = await feed<BalloonRes>(
          `/api/soundings/balloon?id=${site.id}&ts=${b.ts}`,
          1_800_000,
        );
        if (live) {
          setWhere((w) => (w ? { ...w, label: `${site.name} balloon` } : w));
          setHours([{ valid: r.valid, levels: r.levels }]);
        }
        return;
      }
      const m = await feed<ModelRes>(
        `/api/soundings/model?m=HRRR&lat=${where.lat.toFixed(1)}&lon=${where.lon.toFixed(1)}`,
        1_800_000,
      );
      if (!live) return;
      const hs = m.hours.map((h) => ({ valid: h.valid, levels: h.levels }));
      setHours(hs);
      if (!ad) {
        const cape = hs.map((h) => analyze(h.levels)?.ml?.cape ?? 0);
        const max = Math.max(...cape);
        const from = hs.findIndex(
          (h) => Date.parse(h.valid) >= Date.now() - 3600_000,
        );
        const k = cape.findIndex(
          (v, j) => j >= Math.max(0, from) && v >= max * 0.7,
        );
        setI(k >= 0 ? k : Math.max(0, from));
      }
    })()
      .catch(() => live && setFailed(true))
      .finally(() => ctx.done());
    return () => {
      live = false;
    };
    // Once per place.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [where?.lat, where?.lon, balloon]);

  return { where, hours, failed, i, setI };
}
