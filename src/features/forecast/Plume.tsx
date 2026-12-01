"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Ensemble } from "@/app/api/ensemble/route";
import { pick, type Colors } from "@/lib/colors/pick";
import s from "./Plume.module.css";

type Kind = "temp" | "rain";

const alpha = (hex: string, a: number) =>
  `${hex}${Math.round(a * 255)
    .toString(16)
    .padStart(2, "0")}`;

// The owner's colors (Map & data colors), fetched once for pages that don't pass them.
let shared: Promise<Colors> | null = null;
const ownColors = () =>
  (shared ??= fetch("/api/tv/colors")
    .then((r) => (r.ok ? r.json() : {}))
    .catch(() => ({}))) as Promise<Colors>;

/** p in 0..1 of a sorted array. */
const q = (a: number[], p: number) => {
  if (!a.length) return NaN;
  const i = (a.length - 1) * p;
  const lo = Math.floor(i);
  return a[lo] + (a[Math.ceil(i)] - a[lo]) * (i - lo);
};

/**
 * Forecast confidence: every member of the GFS (31) and ECMWF (51) ensembles as a thin line, the
 * two control runs bold, the mean dashed and the middle 80% shaded. Temperature, or rain added
 * up over the 10 days. Drag across it to read any time.
 */
export function Plume({
  lat,
  lon,
  colors: given,
}: {
  lat: number;
  lon: number;
  colors?: Colors;
}) {
  const [kind, setKind] = useState<Kind>("temp");
  const [fetched, setFetched] = useState<Colors | undefined>(undefined);
  const colors = given ?? fetched;
  useEffect(() => {
    if (given) return;
    let on = true;
    void ownColors().then((c) => on && setFetched(c));
    return () => {
      on = false;
    };
  }, [given]);
  const [data, setData] = useState<{ k: string; v: Ensemble | "error" } | null>(
    null,
  );
  const [at, setAt] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const k = `${lat.toFixed(1)},${lon.toFixed(1)}`;

  useEffect(() => {
    let on = true;
    fetch(`/api/ensemble?lat=${lat}&lon=${lon}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((v: Ensemble) => on && setData({ k, v }))
      .catch(() => on && setData({ k, v: "error" }));
    return () => {
      on = false;
    };
  }, [lat, lon, k]);
  const ens = data?.k === k && data.v !== "error" ? data.v : null;

  const c = {
    ecmwf: pick(colors, "plume:ecmwf", "#f5c86b"),
    gfs: pick(colors, "plume:gfs", "#5ac8fa"),
    ctl: pick(colors, "plume:control", "#ffffff"),
    mean: pick(colors, "plume:mean", "#ff7a45"),
    band: pick(colors, "plume:band", "#8b9cff"),
  };

  // Every series in display units: °F, or inches added up from now.
  const view = useMemo(() => {
    if (!ens) return null;
    const src = kind === "temp" ? ens.temp : ens.rain;
    const conv = (a: number[]) => {
      if (kind === "temp") return a.map((v) => v / 10);
      let sum = 0;
      return a.map((v) => (sum += v / 100));
    };
    const gfs = src.gfs.mem.map(conv);
    const ecmwf = src.ecmwf.mem.map(conv);
    const ctl = [conv(src.gfs.ctl), conv(src.ecmwf.ctl)];
    const all = [...gfs, ...ecmwf];
    const n = Math.max(0, ...all.map((m) => m.length));
    const stats = Array.from({ length: n }, (_, i) => {
      const col = all
        .map((m) => m[i])
        .filter(Number.isFinite)
        .sort((a, b) => a - b);
      return {
        lo: q(col, 0.1),
        hi: q(col, 0.9),
        mean: col.reduce((a, b) => a + b, 0) / (col.length || 1),
        min: col[0],
        max: col[col.length - 1],
      };
    });
    const lo = Math.min(...stats.map((x) => x.min));
    const hi = Math.max(...stats.map((x) => x.max));
    return { gfs, ecmwf, ctl, stats, n, lo, hi };
  }, [ens, kind]);

  const time = (i: number) =>
    new Date(((ens?.start ?? 0) + i * (ens?.step ?? 0)) * 1000);
  const fmtDay = (d: Date, o: Intl.DateTimeFormatOptions) =>
    d.toLocaleString("en-US", { timeZone: ens?.tz, ...o });

  // How sure the models are: where the middle 80% first spreads past 10 °F, or the rain range.
  const headline = useMemo(() => {
    if (!view || !ens) return "";
    if (kind === "temp") {
      const i = view.stats.findIndex((x) => x.hi - x.lo > 10);
      if (i < 0) return "The models agree on temperature for all 10 days";
      if (i < 8)
        return "Low confidence: the models already disagree by over 10°";
      return `Confident through ${fmtDay(time(i - 1), { weekday: "long" })}, spread grows after`;
    }
    const end = view.stats[view.n - 1];
    if (!end || end.hi < 0.05) return "Most members keep it dry for 10 days";
    return `Most members: ${end.lo.toFixed(2)}–${end.hi.toFixed(2)} in over 10 days`;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, kind, ens]);

  // Draw (DPR-aware, redrawn on resize).
  useEffect(() => {
    const el = box.current;
    const canvas = cv.current;
    if (!el || !canvas || !view || !ens) return;
    const draw = () => {
      const W = el.clientWidth;
      const H = el.clientHeight;
      const dpr = Math.min(devicePixelRatio || 1, 2);
      canvas.width = W * dpr;
      canvas.height = H * dpr;
      const g = canvas.getContext("2d");
      if (!g) return;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, W, H);
      const pad = { l: 36, r: 8, t: 8, b: 22 };
      const span = view.hi - view.lo || 1;
      const lo = kind === "rain" ? 0 : view.lo - span * 0.05;
      const hi = view.hi + span * 0.05;
      const x = (i: number) =>
        pad.l + (i / Math.max(1, view.n - 1)) * (W - pad.l - pad.r);
      const y = (v: number) =>
        pad.t + (1 - (v - lo) / (hi - lo || 1)) * (H - pad.t - pad.b);
      // Grid and labels.
      g.font = "11px system-ui, sans-serif";
      g.fillStyle = "rgba(244,239,226,0.55)";
      g.strokeStyle = "rgba(255,255,255,0.07)";
      g.lineWidth = 1;
      const steps = 4;
      for (let k2 = 0; k2 <= steps; k2++) {
        const v = lo + ((hi - lo) * k2) / steps;
        g.beginPath();
        g.moveTo(pad.l, y(v));
        g.lineTo(W - pad.r, y(v));
        g.stroke();
        g.fillText(
          kind === "temp" ? `${Math.round(v)}°` : v.toFixed(1),
          2,
          y(v) + 4,
        );
      }
      // A line and the weekday where each new day begins (steps are 3 hours apart).
      let prev = "";
      const starts: number[] = [];
      for (let i = 0; i < view.n; i++) {
        const day = fmtDay(time(i), { day: "numeric" });
        if (day !== prev) starts.push(i);
        prev = day;
      }
      starts.forEach((i, k) => {
        g.beginPath();
        g.moveTo(x(i), pad.t);
        g.lineTo(x(i), H - pad.b);
        g.stroke();
        // Skip a label with no room before the next day's (the first, partial day).
        const next = starts[k + 1];
        if (next !== undefined && x(next) - x(i) < 30) return;
        g.fillText(fmtDay(time(i), { weekday: "short" }), x(i) + 3, H - 6);
      });
      // The middle 80%.
      g.fillStyle = alpha(c.band, 0.22);
      g.beginPath();
      view.stats.forEach((p, i) =>
        i ? g.lineTo(x(i), y(p.hi)) : g.moveTo(x(i), y(p.hi)),
      );
      for (let i = view.n - 1; i >= 0; i--) g.lineTo(x(i), y(view.stats[i].lo));
      g.closePath();
      g.fill();
      const line = (a: number[], color: string, w: number, dash?: number[]) => {
        g.strokeStyle = color;
        g.lineWidth = w;
        g.setLineDash(dash ?? []);
        g.beginPath();
        a.forEach((v, i) => (i ? g.lineTo(x(i), y(v)) : g.moveTo(x(i), y(v))));
        g.stroke();
      };
      for (const m of view.gfs) line(m, alpha(c.gfs, 0.35), 0.8);
      for (const m of view.ecmwf) line(m, alpha(c.ecmwf, 0.42), 0.8);
      for (const m of view.ctl) if (m.length) line(m, c.ctl, 1.8);
      line(
        view.stats.map((p) => p.mean),
        c.mean,
        2.2,
        [6, 4],
      );
      g.setLineDash([]);
      if (at != null && at >= 0 && at < view.n) {
        g.strokeStyle = "rgba(255,255,255,0.7)";
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(x(at), pad.t);
        g.lineTo(x(at), H - pad.b);
        g.stroke();
      }
    };
    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(el);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, at, colors]);

  const pointer = (e: React.PointerEvent) => {
    const el = box.current;
    if (!el || !view) return;
    const r = el.getBoundingClientRect();
    const f = (e.clientX - r.left - 36) / Math.max(1, r.width - 44);
    setAt(Math.max(0, Math.min(view.n - 1, Math.round(f * (view.n - 1)))));
  };
  const read = at != null && view ? view.stats[at] : null;
  const unit = (v: number) =>
    kind === "temp" ? `${Math.round(v)}°` : `${v.toFixed(2)} in`;

  if (data?.k === k && data.v === "error")
    return (
      <p className={s.note}>
        The ensemble forecast isn&apos;t answering right now.
      </p>
    );
  return (
    <div className={s.wrap}>
      <div className={s.top}>
        <p className={s.head}>{ens ? headline : "Loading 82 forecasts…"}</p>
        <div className={s.toggle} role="group" aria-label="Show">
          {(
            [
              ["temp", "Temperature"],
              ["rain", "Rain"],
            ] as const
          ).map(([id, l]) => (
            <button
              key={id}
              type="button"
              aria-pressed={kind === id}
              onClick={() => setKind(id)}
            >
              {l}
            </button>
          ))}
        </div>
      </div>
      <div
        ref={box}
        className={s.chart}
        onPointerDown={pointer}
        onPointerMove={(e) =>
          (e.buttons || e.pointerType === "mouse") && pointer(e)
        }
        onPointerLeave={() => setAt(null)}
        role="img"
        aria-label={`${kind === "temp" ? "Temperature" : "Rain"} from 82 ensemble forecasts. ${headline}`}
      >
        <canvas ref={cv} className={s.canvas} />
      </div>
      <p className={s.read} aria-live="polite">
        {read && ens
          ? `${fmtDay(time(at!), { weekday: "short", hour: "numeric" })} · mean ${unit(read.mean)} · most ${unit(read.lo)} to ${unit(read.hi)}`
          : "Drag across the chart to read any time."}
      </p>
      <p className={s.legend}>
        <i style={{ background: c.ecmwf }} /> ECMWF (51)
        <i style={{ background: c.gfs }} /> GFS (31)
        <i style={{ background: c.ctl }} /> Control runs
        <i style={{ background: c.mean }} /> Mean
        <i style={{ background: alpha(c.band, 0.5) }} /> Middle 80%
      </p>
    </div>
  );
}
