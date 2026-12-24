"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  fileFor,
  hourTag,
  hoursFor,
  kindRamps,
  type RunFiles,
} from "@/features/models/runs";
import type { Recipe } from "@/lib/models/core";
import { useFeed, useMapScene, useScene } from "../core";
import { LegendCard } from "./kit";
import sc from "./Scenes.module.css";
import { inColors } from "@/lib/colors/cv";

type P = Recipe & {
  key: string;
  label: string;
  unit: string;
  colors: string[];
  levels?: number[];
  coarse?: boolean;
  hours?: number[];
  file?: string;
};
type Run = RunFiles & {
  label: string;
  by: string;
  cycles: string[];
  regions: { id: string; b: number[]; f?: number[] }[];
  params: P[];
};

/** Frames made once per session (blob URLs by frame address), so a replay is instant. */
const made = new Map<string, string>();
const FRAMES = 12;
const cycleDate = (c: string) =>
  new Date(
    Date.UTC(+c.slice(0, 4), +c.slice(4, 6) - 1, +c.slice(6, 8), +c.slice(8)),
  );

/** Any model's run (HRRR, RRFS, GFS, the Euro, the RRFS Ensemble), played on fast over the 3D map. */
export default function Models() {
  const ctx = useScene();
  const model = String(ctx.opt.model ?? "hrrr");
  const { data: run, failed } = useFeed<Run>(
    `/api/models/run?model=${model}`,
    900_000,
  );
  const p = run?.params.find((x) => x.key === ctx.opt.p) ?? run?.params[0];
  const reg = run?.regions.find((x) => x.id === "conus") ?? run?.regions[0];
  // A run picked in Admin → Weather Center TV, or the newest one.
  const pin = String(ctx.opt.cycle ?? "");
  const cycle = /^\d{10}$/.test(pin) ? pin : (run?.cycles[0] ?? "");
  const hours = useMemo(() => {
    const h = p && run && cycle ? hoursFor(run, cycle, p) : [];
    if (h.length <= FRAMES) return h;
    return Array.from(
      { length: FRAMES },
      (_, i) => h[Math.round((i * (h.length - 1)) / (FRAMES - 1))],
    );
  }, [p, run, cycle]);
  const urls = useMemo(
    () =>
      p && cycle
        ? hours.map(
            (fh) =>
              `/api/models/map?model=${model}&cycle=${cycle}&fh=${fh}&p=${p.key}&region=conus`,
          )
        : [],
    [p, cycle, hours, model],
  );
  const [ready, setReady] = useState<string[]>([]);
  const [k, setK] = useState(0);
  const box = reg ? (reg.f ?? reg.b) : null;

  // Frames, first hour first, drawn on this device; by the server where it can't.
  useEffect(() => {
    if (!run || !p || !box || !urls.length) return;
    let live = true;
    (async () => {
      const { canDraw, drawFrame } = await import("@/features/models/frames");
      const direct = !!run.tpl && canDraw();
      for (let i = 0; i < urls.length && live; i++) {
        const u = urls[i];
        if (!made.has(u))
          try {
            let blob: Blob;
            if (direct) {
              blob = (
                await drawFrame({
                  ...fileFor(run, cycle, p, hours[i]),
                  fh: hours[i],
                  recipe: p,
                  colors: p.colors,
                  box,
                  width: ctx.tier === "low" ? 1000 : 1600,
                  cities: false,
                })
              ).png;
            } else {
              const r = await fetch(inColors(`${u}&fb=1`));
              if (!r.ok) continue;
              blob = await r.blob();
            }
            made.set(u, URL.createObjectURL(blob));
          } catch {
            continue;
          }
        if (live) setReady((x) => (x.includes(u) ? x : [...x, u]));
      }
    })();
    return () => {
      live = false;
    };
    // One load per screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urls.join()]);

  // Fast loop over the frames that are ready.
  const order = urls.filter((u) => ready.includes(u));
  const n = order.length;
  useEffect(() => {
    if (n < 2) return;
    const t = setInterval(() => setK((x) => (x + 1) % (n + 3)), 330);
    return () => clearInterval(t);
  }, [n]);
  const shown = n ? order[Math.min(k, n - 1)] : null;

  const first = useRef(true);
  useMapScene(
    (kit) => {
      if (!box || !shown) return;
      const coords = [
        [box[0], box[3]],
        [box[2], box[3]],
        [box[2], box[1]],
        [box[0], box[1]],
      ];
      kit.src("tvm", {
        type: "image",
        url: made.get(shown)!,
        coordinates: coords,
      });
      kit.layer({
        id: "tvm",
        type: "raster",
        source: "tvm",
        paint: { "raster-opacity": 0.85, "raster-fade-duration": 0 },
      });
      if (first.current) {
        first.current = false;
        const us = kit.fit(
          [-124.8, 24.4, -66.9, 49.4],
          ctx.portrait ? { bottom: 0.32 } : { right: 0.3 },
        );
        kit.shot(us, {
          ...us,
          zoom: us.zoom + 0.2,
          pitch: ctx.tier === "high" ? 28 : 12,
          bearing: -4,
        });
        ctx.done();
      }
    },
    [!!shown && !!box],
  );
  // Swap frames without rebuilding the layer.
  useEffect(() => {
    const m = ctx.map as unknown as {
      getSource: (
        id: string,
      ) => { updateImage?: (o: object) => void } | undefined;
    } | null;
    if (!m || !shown || !box) return;
    m.getSource("tvm")?.updateImage?.({
      url: made.get(shown)!,
      coordinates: [
        [box[0], box[3]],
        [box[2], box[3]],
        [box[2], box[1]],
        [box[0], box[1]],
      ],
    });
  }, [shown, box, ctx.map]);

  useEffect(() => {
    if (p && run)
      ctx.title({
        title: `${run.label}: ${p.label}`,
      });
    if (failed) ctx.done();
    // ctx.title is stable for this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p, run, failed]);

  if (failed)
    return (
      <p className={sc.note}>The model run isn&apos;t answering right now</p>
    );
  if (!p) return null;
  const fh = shown ? hours[urls.indexOf(shown)] : null;
  const valid =
    cycle && fh != null
      ? new Date(cycleDate(cycle).getTime() + fh * 3600_000)
      : null;
  const levels = p.levels ?? [];
  const items = p.colors
    .slice(0, levels.length || p.colors.length)
    .filter((_, i, a) => a.length <= 8 || i % Math.ceil(a.length / 8) === 0);
  return (
    <LegendCard
      title={`${p.label} · ${p.unit}`}
      items={
        p.kinds
          ? kindRamps(p).map((k) => ({
              label: k.name,
              color: k.colors[Math.floor(k.colors.length * 0.6)],
            }))
          : items.map((c, i) => {
              const at = levels[p.colors.indexOf(c)] ?? i;
              return { label: `${at}`, color: c };
            })
      }
      foot={
        valid
          ? `${cycle.slice(8)}Z run · ${hourTag(fh ?? 0)} · ${valid.toLocaleString([], { weekday: "short", hour: "numeric" })} · ${run?.by === "ECMWF" ? "© ECMWF, CC BY 4.0" : `${n}/${urls.length} frames`}`
          : `Loading frames…`
      }
    />
  );
}
