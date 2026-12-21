"use client";

import { useMemo, useRef, useState } from "react";
import { Sounding3D } from "@/features/soundings/Sounding3D";
import { SkewT } from "@/features/soundings/SkewT";
import { Hodograph } from "@/features/soundings/Hodograph";
import { pick } from "@/lib/colors/pick";
import { analyze } from "@/lib/soundings/thermo";
import { SND_BANDS, SND_LINES } from "@/lib/soundings/style";
import { tvc } from "@/lib/tv/colors";
import { useColors, useScene } from "../core";
import { useRiskSounding } from "./useRiskSounding";
import { Hud, alpha, rr, useClipLoop, type HudCtx } from "./video/clip";
import { glass, pop, riseText, sweep } from "./video/wow";
import s from "./SoundingAd2.module.css";

export const SNDAD2_LEN = 20;
const clamp = (v: number) => Math.max(0, Math.min(1, v));
/** The ad's beats: the hook, four features, the call to action. */
const FEATS = [
  { at: 3.2, k: "EVERY HOUR", t: "The newest HRRR run, hour by hour" },
  { at: 6.2, k: "SKEW-T + HODOGRAPH", t: "The pro charts, drawn live" },
  {
    at: 9.2,
    k: "READ FOR YOU",
    t: "Instability, shear and spin in plain words",
  },
  { at: 12.2, k: "ANYWHERE", t: "Any place in the country, one tap" },
];
const CTA = 15.2;

/**
 * Sounding Ad II (owner W12G, 2026-12-21: a better second design). A real ad, built on the clip
 * clock: the 3D sounding turning full screen, a hook line, four feature beats (the HRRR hours
 * scrubbing through with a timeline, the Skew-T and hodograph sliding in, the numbers counting
 * up, any place), then the call to action.
 */
export default function SoundingAd2() {
  const ctx = useScene();
  const colors = useColors();
  const gold = tvc(colors, "tv:gold");
  const c = (k: string) =>
    pick(
      colors,
      `snd:${k}`,
      [...SND_LINES, ...SND_BANDS].find((x) => x.key === k)?.color ?? "#ffffff",
    );
  const { where, hours, failed, i, setI } = useRiskSounding({
    ad: true,
    balloon: false,
  });
  const tNow = useRef(0);
  const [beat, setBeat] = useState(0);

  useClipLoop((sec) => {
    const t = Math.min(SNDAD2_LEN, sec);
    tNow.current = t;
    // The run scrubs through its hours between the first feature and the call to action.
    if (hours && hours.length > 1) {
      const k = clamp((t - FEATS[0].at) / (CTA - FEATS[0].at));
      const n = Math.min(hours.length - 1, Math.floor(k * hours.length));
      if (n !== i) setI(n);
    }
    const b =
      t >= CTA ? 5 : FEATS.reduce((a, f, q) => (t >= f.at ? q + 1 : a), 0);
    if (b !== beat) setBeat(b);
  }, !!hours);

  const hr = hours?.[Math.min(i, (hours?.length ?? 1) - 1)];
  const a = useMemo(() => (hr ? analyze(hr.levels) : null), [hr]);
  const parcel = a ? (a.ml ?? a.sb ?? a.mu) : null;

  const draw = (h0: HudCtx) => {
    if (!a || !parcel || !where || !hr || !hours) return;
    const h: HudCtx = { ...h0, u: h0.u * (h0.portrait ? 1.4 : 1.15) };
    const { g, w, u } = h;
    const H = h.h;
    const P = h.portrait;
    const t = tNow.current;
    const label = (
      txt: string,
      x: number,
      y: number,
      col: string,
      size = 13,
      align: CanvasTextAlign = "left",
    ) => {
      g.font = `700 ${size * u}px ${h.font.mono}`;
      g.letterSpacing = `${size * 0.2 * u}px`;
      g.textAlign = align;
      g.fillStyle = col;
      g.fillText(txt, x, y);
      g.letterSpacing = "0px";
    };

    // The hook.
    const he = clamp(t / 0.8) * (1 - clamp((t - FEATS[0].at + 0.4) / 0.5));
    if (he > 0) {
      g.save();
      g.globalAlpha = he;
      g.fillStyle = `rgba(2,4,12,${0.45 * he})`;
      g.fillRect(0, 0, w, H);
      label(
        "SSWX WEATHER CENTER PRESENTS",
        w / 2,
        H * 0.36,
        gold,
        P ? 14 : 16,
        "center",
      );
      riseText(
        h,
        "SEE THE SKY",
        w / 2,
        H * 0.36 + (P ? 84 : 100) * u,
        clamp((t - 0.2) / 0.8),
        {
          size: P ? 78 : 104,
          color: "#ffffff",
          align: "center",
        },
      );
      riseText(
        h,
        "IN 3D",
        w / 2,
        H * 0.36 + (P ? 170 : 200) * u,
        clamp((t - 0.6) / 0.8),
        {
          size: P ? 96 : 128,
          color: gold,
          align: "center",
          glow: gold,
        },
      );
      g.restore();
    }

    // The feature beats.
    const f = FEATS.findLast((x) => t >= x.at);
    if (f && t < CTA) {
      const lt = t - f.at;
      const e = clamp(lt / 0.5) * (1 - clamp((lt - 2.6) / 0.4));
      const q = FEATS.indexOf(f);
      const cw = P ? w - 48 * u : 560 * u;
      const cx = P ? 24 * u : 44 * u;
      const cy = P ? 40 * u : 44 * u;
      g.save();
      g.globalAlpha = e;
      g.translate((1 - pop(e)) * -40 * u, 0);
      glass(h, cx, cy, cw, 150 * u, { edge: gold, r: 24, a: 0.9, glow: 14 });
      label(`${q + 1} / 4 · ${f.k}`, cx + 26 * u, cy + 40 * u, gold, 13);
      g.font = `800 ${34 * u}px ${h.font.display}`;
      g.textAlign = "left";
      g.fillStyle = "#ffffff";
      g.fillText(f.t, cx + 26 * u, cy + 96 * u, cw - 52 * u);
      label(
        where.label.toUpperCase(),
        cx + 26 * u,
        cy + 130 * u,
        alpha("#ffffff", 0.6),
        11,
      );
      sweep(h, cx, cy, cw, 150 * u, (lt - 0.2) / 1.1, {
        color: gold,
        a: 0.2,
        r: 24,
      });
      g.restore();

      // The run's timeline under the 3D.
      const te =
        clamp((t - FEATS[0].at) / 0.5) * (1 - clamp((t - CTA + 0.3) / 0.3));
      const tw = P ? w - 48 * u : w * 0.5;
      const tx = P ? 24 * u : (w - tw) / 2;
      const ty = H - (P ? 70 : 60) * u;
      g.save();
      g.globalAlpha = te;
      rr(g, tx, ty, tw, 8 * u, 4 * u);
      g.fillStyle = alpha("#ffffff", 0.15);
      g.fill();
      const k = hours.length > 1 ? i / (hours.length - 1) : 1;
      rr(g, tx, ty, tw * k, 8 * u, 4 * u);
      g.fillStyle = gold;
      g.shadowColor = gold;
      g.shadowBlur = 12 * u;
      g.fill();
      g.shadowBlur = 0;
      const vt = new Date(hr.valid)
        .toLocaleString("en-US", { weekday: "short", hour: "numeric" })
        .toUpperCase();
      label(`HRRR · ${vt}`, tx + tw * k, ty - 12 * u, "#ffffff", 12, "center");
      g.restore();

      // The numbers, read for you (beat 3 on).
      if (q >= 2) {
        const ne = clamp((t - FEATS[2].at) / 0.6);
        const stats: [string, string][] = [
          ["CAPE", `${Math.round(parcel.cape)} J/kg`],
          ["0-1 KM SPIN", `${Math.round(a.srh1 ?? 0)} m²/s²`],
          ["DEEP SHEAR", `${Math.round(a.shear6 ?? 0)} kt`],
        ];
        const sw = (P ? w - 48 * u : 560 * u) / 3 - 8 * u;
        stats.forEach(([k2, v], n) => {
          const x = cx + n * (sw + 12 * u);
          const y = cy + 166 * u;
          const ee = clamp((ne - n * 0.15) / 0.6);
          g.save();
          g.globalAlpha = ee * (q < 4 ? 1 : 0.85);
          glass(h, x, y, sw, 92 * u, {
            edge: alpha("#ffffff", 0.5),
            r: 18,
            a: 0.86,
          });
          g.font = `800 ${26 * u}px ${h.font.display}`;
          g.textAlign = "left";
          g.fillStyle = "#ffffff";
          g.fillText(v, x + 16 * u, y + 46 * u, sw - 26 * u);
          label(k2, x + 16 * u, y + 74 * u, gold, 10);
          g.restore();
        });
      }
    }

    // The call to action.
    const ce = clamp((t - CTA) / 0.7);
    if (ce > 0) {
      const bw = Math.min(w - 48 * u, 900 * u);
      const bh = 330 * u;
      const bx = (w - bw) / 2;
      const by = (H - bh) / 2;
      g.save();
      g.fillStyle = `rgba(2,4,12,${0.55 * ce})`;
      g.fillRect(0, 0, w, H);
      g.globalAlpha = ce;
      g.translate(0, (1 - pop(ce)) * 24 * u);
      glass(h, bx, by, bw, bh, { edge: gold, glow: 36, r: 30, a: 0.92 });
      label(
        "FREE ON THE SSWX WEATHER CENTER",
        w / 2,
        by + 56 * u,
        gold,
        14,
        "center",
      );
      riseText(
        h,
        "IMMERSIVE 3D SOUNDINGS",
        w / 2,
        by + 140 * u,
        clamp((t - CTA) / 0.9),
        {
          size: P ? 50 : 70,
          color: "#ffffff",
          align: "center",
          glow: gold,
        },
      );
      g.font = `600 ${24 * u}px ${h.font.body}`;
      g.textAlign = "center";
      g.fillStyle = alpha("#ffffff", 0.88);
      g.fillText(
        "Every hour of the newest HRRR run, any place",
        w / 2,
        by + 196 * u,
        bw - 40 * u,
      );
      const url = "WEATHER.SSWX.SPACE/3D-SOUNDINGS";
      g.font = `700 ${18 * u}px ${h.font.mono}`;
      const uw = g.measureText(url).width * 1.2 + 60 * u;
      rr(g, w / 2 - uw / 2, by + 230 * u, uw, 56 * u, 28 * u);
      g.strokeStyle = gold;
      g.lineWidth = 2.5 * u;
      g.shadowColor = gold;
      g.shadowBlur = 18 * u * (0.6 + 0.4 * Math.sin(t * 4));
      g.stroke();
      g.shadowBlur = 0;
      label(url, w / 2, by + 265 * u, gold, 18, "center");
      sweep(h, bx, by, bw, bh, (t - CTA - 0.6) / 1.4, {
        color: gold,
        a: 0.22,
        r: 30,
      });
      g.restore();
    }
  };

  if (failed)
    return <p className={s.msg}>The sounding isn&apos;t answering right now</p>;
  if (!a || !hr || !where || !parcel) return null;
  return (
    <div className={s.wrap} data-portrait={ctx.portrait || undefined}>
      <div className={s.full}>
        <Sounding3D a={a} parcel={parcel} c={c} still={ctx.calm} />
      </div>
      <div
        className={s.charts}
        data-on={beat >= 2 && beat < 5 ? "" : undefined}
      >
        <div className={s.panel}>
          <SkewT a={a} parcel={parcel} c={c} />
        </div>
        <div className={s.panel}>
          <Hodograph a={a} c={c} />
        </div>
      </div>
      <Hud draw={draw} />
    </div>
  );
}
