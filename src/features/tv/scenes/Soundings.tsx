"use client";

import { useEffect, useMemo } from "react";
import { Sounding3D } from "@/features/soundings/Sounding3D";
import { SkewT } from "@/features/soundings/SkewT";
import { Hodograph } from "@/features/soundings/Hodograph";
import { pick } from "@/lib/colors/pick";
import { analyze } from "@/lib/soundings/thermo";
import { SND_BANDS, SND_LINES } from "@/lib/soundings/style";
import { useColors, useScene } from "../core";
import { useRiskSounding } from "./useRiskSounding";
import s from "./Soundings.module.css";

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
  const { where, hours, failed, i, setI } = useRiskSounding({
    ad,
    balloon: src === "RAOB",
  });

  // The ad plays the run hour by hour.
  useEffect(() => {
    if (!ad || !hours || hours.length < 2) return;
    const t = setInterval(
      () => setI((x) => (x + 1) % hours.length),
      Math.max(700, (ctx.secs * 1000) / hours.length),
    );
    return () => clearInterval(t);
  }, [ad, hours, ctx.secs, setI]);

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
