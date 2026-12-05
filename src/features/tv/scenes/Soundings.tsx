"use client";

import { useEffect, useMemo, useState } from "react";
import { Sounding3D } from "@/features/soundings/Sounding3D";
import { SkewT } from "@/features/soundings/SkewT";
import { Hodograph } from "@/features/soundings/Hodograph";
import { pick } from "@/lib/colors/pick";
import { analyze, type Level, type Sounding } from "@/lib/soundings/thermo";
import { SND_BANDS, SND_LINES } from "@/lib/soundings/style";
import { bboxCenter, feed, useColors, useScene } from "../core";
import s from "./Soundings.module.css";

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

const miles = (
  a: { lat: number; lon: number },
  b: { lat: number; lon: number },
) =>
  Math.hypot(
    (a.lat - b.lat) * 69,
    (a.lon - b.lon) * 69 * Math.cos((a.lat * Math.PI) / 180),
  );
const when = (iso: string) =>
  new Date(iso).toLocaleString([], {
    weekday: "short",
    hour: "numeric",
    minute: "2-digit",
  });

/**
 * 3D Soundings on the TV: the 3D sounding across the top half, the Skew-T and hodograph sharing
 * the bottom. "risk" reads the day's highest SPC risk area (balloon or HRRR, at the hour storms
 * should get going); "ad" plays a chosen place's HRRR run hour by hour with the 3D held still.
 */
export default function Soundings() {
  const ctx = useScene();
  const colors = useColors();
  const ad = ctx.opt.mode === "ad";
  const src = ad ? "HRRR" : ctx.opt.src === "raob" ? "RAOB" : "HRRR";
  const c = (k: string) =>
    pick(
      colors,
      `snd:${k}`,
      [...SND_LINES, ...SND_BANDS].find((x) => x.key === k)?.color ?? "#ffffff",
    );
  const [where, setWhere] = useState<{
    lat: number;
    lon: number;
    label: string;
  } | null>(null);
  const [hours, setHours] = useState<
    { valid: string; levels: Level[] }[] | null
  >(null);
  const [failed, setFailed] = useState(false);
  const [i, setI] = useState(0);

  // Where: the owner's chosen place (ad), today's #1 chase target, or the middle of the highest SPC risk.
  useEffect(() => {
    let live = true;
    (async () => {
      if (ad) {
        const lat = Number(ctx.opt.lat ?? 35.47);
        const lon = Number(ctx.opt.lon ?? -97.52);
        return {
          lat,
          lon,
          label: String(ctx.opt.label ?? "Oklahoma City, OK"),
        };
      }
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
      if (src === "RAOB") {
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
        // When storms should get going: the first hour the mixed-layer CAPE reaches 70% of the run's peak.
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
  }, [where?.lat, where?.lon, src]);

  // The ad plays the run hour by hour.
  useEffect(() => {
    if (!ad || !hours || hours.length < 2) return;
    const t = setInterval(
      () => setI((x) => (x + 1) % hours.length),
      Math.max(700, (ctx.secs * 1000) / hours.length),
    );
    return () => clearInterval(t);
  }, [ad, hours, ctx.secs]);

  const h = hours?.[Math.min(i, (hours?.length ?? 1) - 1)];
  const a = useMemo(() => (h ? analyze(h.levels) : null), [h]);
  if (failed)
    return <p className={s.msg}>The sounding isn&apos;t answering right now</p>;
  const parcel = a ? (a.ml ?? a.sb ?? a.mu) : null;
  if (!a || !h || !where || !parcel) return null;
  return (
    <div className={s.wrap}>
      <div className={s.top}>
        <Sounding3D a={a} parcel={parcel} c={c} still={ad} />
        <div className={s.tag}>
          <b>{where.label}</b>
          <span>
            {src === "RAOB" ? "Weather balloon" : "HRRR"} · {when(h.valid)}
          </span>
          <span>
            ML CAPE {Math.round(parcel.cape)} J/kg · 0-1 km SRH{" "}
            {Math.round(a.srh1 ?? 0)}
          </span>
        </div>
      </div>
      <div className={s.bottom}>
        <div className={s.panel}>
          <SkewT a={a} parcel={parcel} c={c} />
        </div>
        <div className={s.panel}>
          <Hodograph a={a} c={c} />
        </div>
      </div>
      {ad && (
        <div className={s.ad}>
          <b>Immersive Soundings on SSWX Weather Center!</b>
          <span>weather.sswx.space/3d-soundings</span>
        </div>
      )}
    </div>
  );
}
