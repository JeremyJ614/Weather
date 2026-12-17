"use client";

import { useMemo, useState } from "react";
import { pick } from "@/lib/colors/pick";
import { PLUNGE_LEVELS, thermalDef } from "@/lib/thermal/style";
import { useColors, useMapScene, useScene } from "../core";
import {
  dayName,
  rgb,
  sample,
  upsample,
  useThermal,
  type Thermal,
} from "./thermal";
import s from "./Thermal.module.css";

const W = 720;
const H = 640;
const N = 85;
const S = 12;
const my = (lat: number) =>
  Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
const Y0 = my(N);
const Y1 = my(S);
const rowLat = Array.from(
  { length: H },
  (_, r) =>
    (Math.atan(Math.exp(Y0 + ((Y1 - Y0) * (r + 0.5)) / H)) * 360) / Math.PI -
    90,
);
const latRow = (lat: number) => ((my(lat) - Y0) / (Y1 - Y0)) * H;

type Map2 = {
  setProjection?: (p: unknown) => void;
  getSource?: (id: string) => unknown;
};
function setProjection(m: unknown, globe: boolean) {
  const mm = m as Map2;
  try {
    mm.setProjection?.({ type: globe ? "globe" : "mercator" });
  } catch {
    try {
      mm.setProjection?.(globe ? "globe" : "mercator");
    } catch {
      /* not offered here */
    }
  }
}

/** The 3° model grid smoothed 3× (Catmull-Rom, wrapping in longitude) once per day. */
const fine = (d: Thermal) => {
  const p = d.plunge;
  const F = 3;
  const g = {
    ...p,
    dlat: p.dlat / F,
    dlon: p.dlon / F,
    nx: p.nx * F,
    ny: (p.ny - 1) * F + 1,
  };
  return { g, t: p.days.map((x) => upsample(x.t, p.nx, p.ny, F, true).v) };
};

/** The 850 mb temperature at a moment (day index with a fraction), blended between days. */
const tAt = (
  s: ReturnType<typeof fine>,
  f: number,
  lat: number,
  lon: number,
) => {
  const k = Math.min(s.t.length - 1, Math.floor(f));
  const a = Math.min(1, f - k);
  const k1 = Math.min(s.t.length - 1, k + 1);
  return (
    sample(s.g, s.t[k], lat, lon, true) * (1 - a) +
    sample(s.g, s.t[k1], lat, lon, true) * a
  );
};

/**
 * Polar Plunge (W4-3): a globe tilted over the Arctic with the 850 mb cold air (GFS) spilling
 * south day by day, wind streamlines riding it, the polar vortex drawn as a turning swirl where
 * the 500 mb heights are lowest, and one city's afternoon high counting down. All drawn into the
 * map itself (canvas sources), so the video captures every frame.
 */
export default function PolarPlunge() {
  const ctx = useScene();
  const colors = useColors();
  const data = useThermal();
  const cityName = String(ctx.opt.city ?? "Minneapolis");
  const dayMs = Number(ctx.opt.speed ?? 1600);
  const streams = ctx.opt.streams !== "off";
  const [f, setF] = useState(0);
  const [end, setEnd] = useState(false);

  const city = data?.cities.find((c) => c.name === cityName) ?? data?.cities[0];
  const coldest = useMemo(() => {
    if (!data) return null;
    let best = { t: Infinity, k: 0 };
    data.plunge.days.forEach((d, k) => {
      for (let lat = 26; lat <= 49; lat += 1.5)
        for (let lon = -124; lon <= -68; lon += 1.5) {
          const t = sample(data.plunge, d.t, lat, lon, true);
          if (t < best.t) best = { t, k };
        }
    });
    return {
      t: Math.round(best.t),
      day: dayName(data.plunge.days[best.k].valid),
    };
  }, [data]);

  useMapScene(
    (kit) => {
      if (!data) return;
      setProjection(kit.m, true);
      const sm = fine(data);
      const LW = ctx.tier === "low" ? 240 : 360;
      const LH = ctx.tier === "low" ? 214 : 320;
      const halves = [
        { id: "pp-w", lon0: -180 },
        { id: "pp-e", lon0: 0 },
      ].map((h) => {
        const main = document.createElement("canvas");
        main.width = W;
        main.height = H;
        const trail = document.createElement("canvas");
        trail.width = W;
        trail.height = H;
        const low = document.createElement("canvas");
        low.width = LW;
        low.height = LH;
        kit.src(h.id, {
          type: "canvas",
          canvas: main,
          animate: true,
          coordinates: [
            [h.lon0, N],
            [h.lon0 + 180, N],
            [h.lon0 + 180, S],
            [h.lon0, S],
          ],
        });
        kit.layer({
          id: h.id,
          type: "raster",
          source: h.id,
          paint: { "raster-opacity": 1, "raster-fade-duration": 0 },
        });
        return { ...h, main, trail, low };
      });
      const lv = PLUNGE_LEVELS;
      const ramp = lv.map((_, i) =>
        rgb(pick(colors, `thermal:cold:${i}`, thermalDef(`thermal:cold:${i}`))),
      );
      const stream = pick(
        colors,
        "thermal:stream",
        thermalDef("thermal:stream"),
      );
      const vortex = pick(
        colors,
        "thermal:vortex",
        thermalDef("thermal:vortex"),
      );
      const paintLow = (fr: number) => {
        for (const h of halves) {
          const g = h.low.getContext("2d")!;
          const img = g.createImageData(LW, LH);
          for (let r = 0; r < LH; r++) {
            const lat =
              rowLat[Math.min(H - 1, Math.round(((r + 0.5) * H) / LH))];
            for (let c = 0; c < LW; c++) {
              const t = tAt(sm, fr, lat, h.lon0 + ((c + 0.5) * 180) / LW);
              const o = (r * LW + c) * 4;
              if (!(t < 0)) {
                img.data[o + 3] = 0;
                continue;
              }
              let i = 0;
              while (i < lv.length - 1 && t > lv[i + 1]) i++;
              const a = ramp[i];
              const b = ramp[Math.min(i + 1, lv.length - 1)];
              const u =
                i < lv.length - 1
                  ? Math.max(0, Math.min(1, (t - lv[i]) / (lv[i + 1] - lv[i])))
                  : 0;
              img.data[o] = a[0] + (b[0] - a[0]) * u;
              img.data[o + 1] = a[1] + (b[1] - a[1]) * u;
              img.data[o + 2] = a[2] + (b[2] - a[2]) * u;
              img.data[o + 3] = Math.round(
                255 * Math.min(0.82, 0.15 + Math.min(1, -t / 30) * 0.7),
              );
            }
          }
          g.putImageData(img, 0, 0);
        }
      };
      // Particles: positions in degrees, carried by the day's 850 mb wind.
      const P = streams ? (ctx.tier === "low" ? 600 : 1400) : 0;
      const parts = Array.from({ length: P }, () => ({
        lat: 20 + Math.random() * 64,
        lon: -180 + Math.random() * 360,
        age: Math.random() * 80,
      }));
      const t0 = performance.now();
      let last = t0;
      let lowAt = -1;
      let raf = 0;
      const frame = (now: number) => {
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now;
        const fr = Math.max(
          0,
          Math.min(data.plunge.days.length - 1, (now - t0 - 1200) / dayMs),
        );
        const maxF = data.plunge.days.length - 1;
        if (
          Math.abs(fr - lowAt) > 0.08 ||
          lowAt < 0 ||
          (fr === maxF && lowAt !== maxF)
        ) {
          paintLow(fr);
          lowAt = fr;
          setF(fr);
        }
        if (now - t0 > 1200 + maxF * dayMs + 1600) setEnd(true);
        const k = Math.round(fr);
        const day = data.plunge.days[k];
        for (const h of halves) {
          const g = h.trail.getContext("2d")!;
          g.globalCompositeOperation = "destination-in";
          g.fillStyle = "rgba(0,0,0,0.9)";
          g.fillRect(0, 0, W, H);
          g.globalCompositeOperation = "source-over";
          g.strokeStyle = stream;
          g.lineWidth = 1.3;
          g.globalAlpha = 0.85;
        }
        for (const p of parts) {
          const u = sample(data.plunge, day.u, p.lat, p.lon, true);
          const v = sample(data.plunge, day.v, p.lat, p.lon, true);
          p.age += 1;
          if (!Number.isFinite(u) || p.age > 90 || p.lat > 84 || p.lat < 16) {
            p.lat = 20 + Math.random() * 64;
            p.lon = -180 + Math.random() * 360;
            p.age = 0;
            continue;
          }
          const k2 = 0.09 * dt * 60;
          const nlat = p.lat + v * k2 * 0.08;
          let nlon =
            p.lon +
            (u * k2 * 0.08) / Math.max(0.2, Math.cos((p.lat * Math.PI) / 180));
          if (nlon > 180) nlon -= 360;
          if (nlon < -180) nlon += 360;
          const h = halves[p.lon < 0 ? 0 : 1];
          if (nlon < 0 === p.lon < 0) {
            const g = h.trail.getContext("2d")!;
            g.beginPath();
            g.moveTo(((p.lon - h.lon0) / 180) * W, latRow(p.lat));
            g.lineTo(((nlon - h.lon0) / 180) * W, latRow(nlat));
            g.stroke();
          }
          p.lat = nlat;
          p.lon = nlon;
        }
        // The polar vortex: the lowest 500 mb height north of 50N, turning.
        let lo = { z: Infinity, lat: 80, lon: -90 };
        for (let lat = 52; lat <= 86; lat += 3)
          for (let lon = -180; lon < 180; lon += 6) {
            const z = sample(data.plunge, day.z, lat, lon, true);
            if (z < lo.z) lo = { z, lat, lon };
          }
        for (const h of halves) {
          const g = h.main.getContext("2d")!;
          g.clearRect(0, 0, W, H);
          g.imageSmoothingEnabled = true;
          g.drawImage(h.low, 0, 0, W, H);
          g.drawImage(h.trail, 0, 0);
          const inHalf = lo.lon < 0 === h.lon0 < 0;
          if (inHalf) {
            const cx = ((lo.lon - h.lon0) / 180) * W;
            const cy = latRow(lo.lat);
            const spin = ((now - t0) / 1000) * 1.4;
            g.save();
            g.translate(cx, cy);
            g.strokeStyle = vortex;
            g.shadowColor = vortex;
            g.shadowBlur = 12;
            for (let arm = 0; arm < 3; arm++) {
              g.beginPath();
              for (let q = 0; q <= 40; q++) {
                const a = spin + arm * ((Math.PI * 2) / 3) + q * 0.12;
                const r = 4 + q * 1.6;
                g.lineTo(Math.cos(a) * r * 1.6, Math.sin(a) * r);
              }
              g.lineWidth = 3;
              g.globalAlpha = 0.85;
              g.stroke();
            }
            g.restore();
            g.globalAlpha = 1;
          }
        }
        raf = requestAnimationFrame(frame);
      };
      raf = requestAnimationFrame(frame);
      const from = {
        center: [-98, 60] as [number, number],
        zoom: ctx.portrait ? 1.35 : 1.7,
        pitch: 18,
        bearing: 0,
      };
      kit.shot(from, {
        center: [-96, 50],
        zoom: from.zoom + 0.45,
        pitch: ctx.tier === "high" ? 38 : 26,
        bearing: 6,
      });
      const done = setTimeout(() => ctx.done(), 1400);
      return () => {
        cancelAnimationFrame(raf);
        clearTimeout(done);
        setProjection(kit.m, false);
      };
    },
    [data, colors, dayMs, streams],
  );

  if (data === null)
    return (
      <div className={s.root}>
        <p className={s.empty}>
          The GFS cold air fields are being built. They refresh twice a day.
        </p>
      </div>
    );
  if (!data || !city) return <div className={s.root} />;
  const k = Math.min(city.days.length - 1, Math.round(f));
  const a = Math.min(1, f - Math.floor(f));
  const k0 = Math.floor(f);
  const k1 = Math.min(city.days.length - 1, k0 + 1);
  const hi = Math.round(city.days[k0].hi * (1 - a) + city.days[k1].hi * a);
  const first = city.days[0].hi;
  const low = Math.min(...city.days.map((x) => x.hi));
  return (
    <div className={s.root} data-portrait={ctx.portrait || undefined}>
      <div className={s.day} key={k}>
        <span>Day {k + 1} of 7</span>
        <b>{dayName(data.plunge.days[k].valid)}</b>
      </div>
      <section className={s.counter} data-cold={hi <= 32 || undefined}>
        <span>{city.name} afternoon high</span>
        <b>{hi}°</b>
        <em>
          {first}° on day 1 · {low}° at the coldest
        </em>
      </section>
      {coldest && (
        <span className={s.chip}>
          Coldest 850 mb air over the lower 48 this week: {coldest.t}°C on{" "}
          {coldest.day}
        </span>
      )}
      {end && (
        <div className={s.end}>
          <b>Bundle up</b>
          <span>Winter Center · weather.sswx.space</span>
          <em>
            GFS run{" "}
            {new Date(data.run).toLocaleString("en-US", {
              month: "short",
              day: "numeric",
              hour: "numeric",
              timeZone: "UTC",
            })}{" "}
            UTC
          </em>
        </div>
      )}
    </div>
  );
}
