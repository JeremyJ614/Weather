"use client";

import { groundOn, lowerGround, raiseGround } from "./space/ground";
import { useEffect, useMemo, useState } from "react";
import { EF_COLORS } from "@/lib/colors/ef";
import { pick } from "@/lib/colors/pick";
import { colorOf } from "@/lib/warnings/style";
import { STATE_BOUNDS } from "@/lib/map/stateBounds";
import { tvc } from "@/lib/tv/colors";
import { CONUS, feed, useColors, useMapScene, useScene } from "../core";
import { LegendCard, lineFeature, pathRings, polyFeature } from "./kit";

type Track = { d: string; ef: string; date: string; st: string };
type Poly = { d: string; kind: "TO" | "SV" | "FF"; tier: number; date: string };

const ORDER = ["EFU", "EF0", "EF1", "EF2", "EF3", "EF4", "EF5"];
const ISO = (t: number) => new Date(t).toISOString().slice(0, 10);

/** Options (Share pages: `o.days`, `o.state`, `o.zoom`, `o.warn`), clamped to safe values. */
export function tracksWarnOpt(opt: Record<string, string | number | boolean>) {
  const days = Math.min(730, Math.max(1, Math.round(Number(opt.days) || 30)));
  const st = String(opt.state ?? "US").toUpperCase();
  const state = STATE_BOUNDS[st] ? st : "US";
  const zoom = Math.min(4, Math.max(-2, Number(opt.zoom) || 0));
  const warn = opt.warn !== 0 && opt.warn !== "0" && opt.warn !== false;
  return { days, state, zoom, warn };
}

/** First point of a path, in degrees (to place a warning inside a state's box). */
const firstPoint = (d: string) => pathRings(d)[0]?.[0];
const inBox = (p: [number, number] | undefined, b: number[]) =>
  !!p && p[0] >= b[0] && p[0] <= b[2] && p[1] >= b[1] && p[1] <= b[3];

/**
 * Tornado tracks with tornado warnings under them, for any window (1 day to 2 years), the whole
 * country or one state, at any zoom (Fix list #44 B1).
 */
export default function TracksWarn() {
  const ctx = useScene();
  const colors = useColors();
  const { days, state, zoom, warn } = tracksWarnOpt(ctx.opt);
  const [tracks, setTracks] = useState<Track[] | null>(null);
  const [polys, setPolys] = useState<Poly[]>([]);

  useEffect(() => {
    let live = true;
    const now = Date.now();
    const from = ISO(now - days * 864e5);
    const to = ISO(now);
    feed<{ tracks: Track[] }>(
      `/api/history/tornadoes?from=${from}&to=${to}`,
      1_800_000,
    )
      .then((r) => live && setTracks(r.tracks))
      .catch(() => live && setTracks([]));
    if (warn) {
      // The warning archive serves 30 days at a time, then whole months.
      const urls = [`/api/history/warnings?days=${Math.min(30, days)}`];
      if (days > 30) {
        const months = new Set<string>();
        for (let d = 31; d <= days; d += 10)
          months.add(ISO(now - d * 864e5).slice(0, 7));
        months.add(from.slice(0, 7));
        for (const m of months) urls.push(`/api/history/warnings?month=${m}`);
      }
      Promise.all(
        urls.map((u) =>
          feed<{ polys: Poly[] }>(u, 1_800_000).catch(() => ({ polys: [] })),
        ),
      ).then((all) => {
        if (!live) return;
        const seen = new Set<string>();
        const out: Poly[] = [];
        for (const r of all)
          for (const p of r.polys) {
            const k = p.d.slice(0, 40) + p.date;
            if (p.kind !== "TO" || p.date < from || seen.has(k)) continue;
            seen.add(k);
            out.push(p);
          }
        setPolys(out);
      });
    }
    return () => {
      live = false;
    };
  }, [days, warn]);

  const box = state === "US" ? null : STATE_BOUNDS[state];
  const shownTracks = useMemo(
    () => (tracks ?? []).filter((t) => !box || t.st === state),
    [tracks, box, state],
  );
  const shownPolys = useMemo(
    () =>
      !warn
        ? []
        : box
          ? polys.filter((p) => inBox(firstPoint(p.d), box))
          : polys,
    [polys, box, warn],
  );
  const counts = useMemo(() => {
    const c = new Map<string, number>();
    for (const x of shownTracks) c.set(x.ef, (c.get(x.ef) ?? 0) + 1);
    return c;
  }, [shownTracks]);

  useMapScene(
    (kit) => {
      if (!tracks) return;
      kit.src("tvtw-w", {
        type: "geojson",
        data: {
          type: "FeatureCollection",
          features: shownPolys.map((p) => polyFeature(p.d, {})),
        },
      });
      const wc = pick(
        colors,
        "warn:Tornado Warning",
        colorOf("Tornado Warning"),
      );
      kit.layer({
        id: "tvtw-wf",
        type: "fill",
        source: "tvtw-w",
        paint: { "fill-color": wc, "fill-opacity": 0.12 },
      });
      kit.layer({
        id: "tvtw-wl",
        type: "line",
        source: "tvtw-w",
        paint: { "line-color": wc, "line-width": 0.8, "line-opacity": 0.7 },
      });
      kit.src("tvtw-t", {
        type: "geojson",
        data: {
          type: "FeatureCollection",
          features: shownTracks.map((x) =>
            lineFeature(x.d, {
              c: pick(colors, `ef:${x.ef}`, EF_COLORS[x.ef] ?? "#ffffff"),
              r: ORDER.indexOf(x.ef),
            }),
          ),
        },
      });
      for (const [id, w, blur, op] of [
        ["tvtw-tg", 3, 4, 0.55],
        ["tvtw-tl", 1.2, 0, 1],
      ] as const)
        kit.layer({
          id,
          type: "line",
          source: "tvtw-t",
          layout: {
            "line-cap": "round",
            "line-join": "round",
            "line-sort-key": ["get", "r"],
          },
          paint: {
            "line-color": ["get", "c"],
            "line-width": ["+", w, ["*", ["get", "r"], w === 3 ? 1.6 : 0.5]],
            "line-blur": blur,
            "line-opacity": op,
          },
        });
      const fit = kit.fit(
        box ?? CONUS,
        ctx.portrait ? { bottom: 0.32 } : { right: 0.3 },
      );
      const end = { ...fit, zoom: fit.zoom + zoom };
      raiseGround(kit, ctx, end.zoom);
      kit.shot(
        {
          ...end,
          zoom: end.zoom + (groundOn(ctx) ? 0.15 : -0.3),
          pitch: groundOn(ctx) ? 38 : 0,
          bearing: groundOn(ctx) ? 10 : 0,
        },
        {
          ...end,
          zoom: end.zoom + (groundOn(ctx) ? 0.55 : 0),
          pitch: groundOn(ctx) ? 52 : 20,
          bearing: groundOn(ctx) ? -12 : -6,
        },
      );
      ctx.done();
      const where = state === "US" ? "" : ` in ${state}`;
      const span = days === 1 ? "Last 24 Hours" : `Last ${days} Days`;
      ctx.title({
        title: `${shownTracks.length.toLocaleString()} Surveyed Tornadoes${where}, ${span}`,
      });
      return () => lowerGround(ctx);
    },
    [shownTracks, shownPolys, colors, zoom],
  );

  if (!tracks) return null;
  const items = ORDER.filter((k) => counts.has(k)).map((k) => ({
    label: `${k} · ${counts.get(k)}`,
    color: pick(colors, `ef:${k}`, EF_COLORS[k]),
  }));
  if (warn)
    items.push({
      label: `Tornado warnings · ${shownPolys.length.toLocaleString()}`,
      color: pick(colors, "warn:Tornado Warning", colorOf("Tornado Warning")),
    });
  return (
    <LegendCard
      title="Tornado tracks and warnings"
      items={
        items.length
          ? items
          : [
              {
                label: "No tornadoes in this window",
                color: tvc(colors, "tv:muted"),
              },
            ]
      }
      foot={`NWS damage surveys and IEM warnings${state === "US" ? "" : ` · ${state} (warnings by area)`}`}
    />
  );
}
