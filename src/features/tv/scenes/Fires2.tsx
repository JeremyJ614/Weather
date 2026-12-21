"use client";

import { useMemo, useRef } from "react";
import { tvc } from "@/lib/tv/colors";
import { useColors, useFeed, useMapScene, useScene } from "../core";
import { Hud, alpha, useClipLoop, type HudCtx } from "./video/clip";
import { glass, pop, riseText, seeded, smooth, sweep } from "./video/wow";

type Fire = {
  geometry: { coordinates: [number, number] };
  properties: {
    id: string;
    name: string;
    acres: number;
    color: string;
    contain?: string;
  };
};
type FC = { type: "FeatureCollection"; features: Fire[] };
type Perim = {
  type: "FeatureCollection";
  features: {
    type: "Feature";
    geometry: GeoJSON.Geometry;
    properties: { poly_IncidentName?: string; poly_GISAcres?: number };
  }[];
};

const CONTAIN: Record<string, string> = {
  low: "LITTLE CONTAINMENT",
  mid: "PARTLY CONTAINED",
  high: "MOSTLY CONTAINED",
};
const stateOf = (id: string) => /^\d{4}-([A-Z]{2})/.exec(id)?.[1] ?? "";
const fmt = (n: number) => Math.round(n).toLocaleString("en-US");
const clamp = (v: number) => Math.max(0, Math.min(1, v));
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
/** Seconds: the national open, then each fire's visit. */
const OPEN = 4;
const VISIT = 4.6;
export const fires2Length = (n: number) => OPEN + n * VISIT + 2.4;

/**
 * A fire's footprint at true size when no official perimeter is out yet: a ragged ring with the
 * burned area's acres (an acre is 4,046.86 m²), shaped by a seeded wobble so it reads as a burn
 * scar, not a dot. Labeled on screen as "area to scale".
 */
function footprint(
  lon: number,
  lat: number,
  ac: number,
  seed: number,
): GeoJSON.Polygon {
  const r = Math.sqrt((ac * 4046.86) / Math.PI);
  const rnd = seeded(seed);
  const ph = [rnd() * 6, rnd() * 6, rnd() * 6];
  const ring: [number, number][] = [];
  for (let i = 0; i <= 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    const k =
      1 +
      0.16 * Math.sin(a * 2 + ph[0]) +
      0.1 * Math.sin(a * 3 + ph[1]) +
      0.06 * Math.sin(a * 7 + ph[2]);
    const d = r * k;
    ring.push([
      +(
        lon +
        (Math.cos(a) * d) / (111320 * Math.cos((lat * Math.PI) / 180))
      ).toFixed(5),
      +(lat + (Math.sin(a) * d * 0.8) / 110540).toFixed(5),
    ]);
  }
  ring[48] = ring[0];
  return { type: "Polygon", coordinates: [ring] };
}

/**
 * Wildfire Map II and Five Biggest Fires II (owner W12G, 2026-12-21: show the fires' areas, not
 * dots). The country opens with every active fire as an ember glow, then the camera flies down in
 * 3D to the biggest fires one by one: each burns on as its official NIFC perimeter (or, until one
 * is out, its footprint at true size) with a glowing fire line and drifting embers, and a card
 * gives the name, state, acres and containment. On the clip clock.
 */
export default function Fires2() {
  const ctx = useScene();
  const colors = useColors();
  const list = ctx.opt.view === "list";
  const stops = list ? 5 : 3;
  const { data } = useFeed<FC>("/api/fire/map?layer=fires", 900_000);
  const { data: per } = useFeed<Perim>(
    "/api/fire/map?layer=perimeters",
    900_000,
  );
  const ember = tvc(colors, "tv:wind:4");
  const top = useMemo(
    () =>
      [...(data?.features ?? [])]
        .sort((a, b) => b.properties.acres - a.properties.acres)
        .slice(0, stops),
    [data, stops],
  );
  const len = fires2Length(top.length);
  const cams = useRef<{ wide: object; at: object[] } | null>(null);
  const tNow = useRef(0);

  useMapScene(
    (kit) => {
      if (!data || !per) return;
      // Each top fire's area: its official perimeter, else its footprint at true size.
      const areas = top.map((f, i) => {
        const n = norm(f.properties.name);
        const hit = per.features.find(
          (p) => norm(p.properties.poly_IncidentName ?? "") === n,
        );
        const [lon, lat] = f.geometry.coordinates;
        return {
          type: "Feature" as const,
          geometry:
            hit?.geometry ?? footprint(lon, lat, f.properties.acres, i + 3),
          properties: { i, official: hit ? 1 : 0, color: f.properties.color },
        };
      });
      kit.src("tf2-a", {
        type: "geojson",
        data: { type: "FeatureCollection", features: areas },
      });
      kit.src("tf2-o", { type: "geojson", data: per });
      kit.layer({
        id: "tf2-of",
        type: "fill",
        source: "tf2-o",
        paint: { "fill-color": ember, "fill-opacity": 0.4 },
      });
      kit.layer({
        id: "tf2-af",
        type: "fill",
        source: "tf2-a",
        paint: { "fill-color": "#1a0703", "fill-opacity": 0.55 },
      });
      kit.layer({
        id: "tf2-ag",
        type: "line",
        source: "tf2-a",
        paint: {
          "line-color": ember,
          "line-width": 14,
          "line-blur": 10,
          "line-opacity": 0.7,
        },
      });
      kit.layer({
        id: "tf2-al",
        type: "line",
        source: "tf2-a",
        paint: { "line-color": "#ffd27a", "line-width": 2.2 },
      });
      const side = ctx.portrait
        ? { top: 0.16, bottom: 0.42 }
        : { top: 0.16, bottom: 0.12, left: 0.04, right: 0.38 };
      const wide = kit.fit([-124.8, 24.4, -66.9, 49.4], side);
      const at = areas.map((a, i) => {
        let b: [number, number, number, number] = [180, 90, -180, -90];
        const walk = (c: unknown): void => {
          if (typeof (c as number[])[0] === "number") {
            const [x, y] = c as number[];
            b = [
              Math.min(b[0], x),
              Math.min(b[1], y),
              Math.max(b[2], x),
              Math.max(b[3], y),
            ];
          } else (c as unknown[]).forEach(walk);
        };
        walk((a.geometry as { coordinates: unknown }).coordinates);
        const cx = (b[0] + b[2]) / 2;
        const cy = (b[1] + b[3]) / 2;
        const hw = Math.max(0.12, (b[2] - b[0]) * 0.8);
        const hh = Math.max(0.08, (b[3] - b[1]) * 0.8);
        const f = kit.fit([cx - hw, cy - hh, cx + hw, cy + hh], side);
        return {
          ...f,
          zoom: Math.min(f.zoom, 11.5),
          pitch: ctx.tier === "low" ? 25 : 55,
          bearing: i % 2 ? 18 : -18,
        };
      });
      cams.current = { wide: { ...wide, pitch: 0, bearing: 0 }, at };
      kit.shot(cams.current.wide as never);
      ctx.done();
      return () => {
        cams.current = null;
      };
    },
    [data, per, top],
  );

  useClipLoop(
    (sec) => {
      const t = Math.min(len, sec);
      tNow.current = t;
      const m = ctx.map as unknown as {
        jumpTo: (o: object) => void;
        getLayer: (id: string) => unknown;
        setPaintProperty: (l: string, k: string, v: number) => void;
      } | null;
      const C = cams.current;
      if (!m || !C || ctx.editing) return;
      if (m.getLayer("tf2-ag") && !ctx.calm)
        m.setPaintProperty(
          "tf2-ag",
          "line-opacity",
          0.45 + 0.35 * Math.abs(Math.sin(t * 4.3) * Math.sin(t * 2.1 + 1)),
        );
      type Cm = {
        center: [number, number];
        zoom: number;
        pitch: number;
        bearing: number;
      };
      const W = C.wide as Cm;
      if (ctx.calm || !C.at.length) return m.jumpTo(C.at[0] ?? W);
      const i = Math.min(
        C.at.length - 1,
        Math.max(-1, Math.floor((t - OPEN + 1.4) / VISIT)),
      );
      const from = (i <= 0 ? W : (C.at[i - 1] as Cm)) as Cm;
      const to = (i < 0 ? W : (C.at[i] as Cm)) as Cm;
      const lt = t - (OPEN - 1.4) - i * VISIT;
      const k = i < 0 ? 0 : smooth(clamp(lt / 2));
      // Hops between fires pull back first, so each visit reads as a flight.
      const back =
        i > 0
          ? Math.sin(Math.PI * k) *
            Math.min(3, Math.abs(from.zoom - W.zoom) * 0.5)
          : 0;
      const out =
        t > OPEN + C.at.length * VISIT
          ? smooth(clamp((t - OPEN - C.at.length * VISIT) / 1.8))
          : 0;
      const mix = (a: number, b: number) => a + (b - a) * k;
      let cam: Cm = {
        center: [
          mix(from.center[0], to.center[0]),
          mix(from.center[1], to.center[1]),
        ],
        zoom: mix(from.zoom, to.zoom) - back + 0.03 * Math.max(0, lt - 2),
        pitch: mix(from.pitch ?? 0, to.pitch ?? 0),
        bearing:
          mix(from.bearing ?? 0, to.bearing ?? 0) + Math.max(0, lt - 2) * 2,
      };
      if (out > 0)
        cam = {
          center: [
            cam.center[0] + (W.center[0] - cam.center[0]) * out,
            cam.center[1] + (W.center[1] - cam.center[1]) * out,
          ],
          zoom: cam.zoom + (W.zoom - cam.zoom) * out,
          pitch: cam.pitch * (1 - out),
          bearing: cam.bearing * (1 - out),
        };
      m.jumpTo(cam);
    },
    !!(data && per),
  );

  const draw = (h0: HudCtx) => {
    if (!data || !per) return;
    const h: HudCtx = { ...h0, u: h0.u * (h0.portrait ? 1.4 : 1.1) };
    const { g, w, u } = h;
    const H = h.h;
    const P = h.portrait;
    const t = tNow.current;
    const m = ctx.map as unknown as {
      project: (l: [number, number]) => { x: number; y: number };
      getZoom: () => number;
    } | null;
    if (!m) return;
    const label = (
      txt: string,
      x: number,
      y: number,
      c: string,
      size = 13,
      align: CanvasTextAlign = "left",
    ) => {
      g.font = `700 ${size * u}px ${h.font.mono}`;
      g.letterSpacing = `${size * 0.18 * u}px`;
      g.textAlign = align;
      g.fillStyle = c;
      g.fillText(txt, x, y);
      g.letterSpacing = "0px";
    };
    const z = m.getZoom();

    // Every active fire as an ember glow while the map is wide.
    const wideK = clamp((7 - z) / 2);
    if (wideK > 0) {
      g.save();
      g.globalCompositeOperation = "lighter";
      data.features.forEach((f, i) => {
        const p = m.project(f.geometry.coordinates);
        const r = (4 + Math.log10(f.properties.acres + 10) * 5) * u;
        const fl = 0.75 + 0.25 * Math.sin(t * 7 + i * 1.7);
        const e = clamp((t - 0.4 - i * 0.03) / 0.5);
        const gr = g.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 2.4);
        gr.addColorStop(0, alpha("#fff1c4", 0.95 * fl * e * wideK));
        gr.addColorStop(0.3, alpha(f.properties.color, 0.7 * fl * e * wideK));
        gr.addColorStop(1, alpha(ember, 0));
        g.fillStyle = gr;
        g.beginPath();
        g.arc(p.x, p.y, r * 2.4, 0, Math.PI * 2);
        g.fill();
      });
      g.restore();
    }

    // Opening title and count.
    const oe = clamp(t / 0.7) * (1 - clamp((t - OPEN + 0.6) / 0.6));
    if (oe > 0) {
      const acresAll = data.features.reduce(
        (a, f) => a + f.properties.acres,
        0,
      );
      g.save();
      g.globalAlpha = oe;
      const bw = P ? w - 48 * u : 520 * u;
      const bx = P ? 24 * u : w - bw - 40 * u;
      const by = P ? H * 0.6 : H * 0.28;
      glass(h, bx, by, bw, 230 * u, { edge: ember, r: 24, a: 0.9, glow: 20 });
      label(
        list ? "THE FIVE BIGGEST FIRES" : "ACTIVE WILDFIRES",
        bx + 26 * u,
        by + 40 * u,
        ember,
        13,
      );
      riseText(
        h,
        fmt(data.features.length * smooth(clamp((t - 0.3) / 1.2))),
        bx + 26 * u,
        by + 118 * u,
        clamp(t / 0.8),
        {
          size: 82,
          color: "#ffffff",
          glow: ember,
        },
      );
      label(
        "FIRES BURNING",
        bx + 26 * u + 170 * u,
        by + 112 * u,
        alpha("#ffffff", 0.8),
        13,
      );
      g.font = `600 ${22 * u}px ${h.font.body}`;
      g.fillStyle = alpha("#ffffff", 0.88);
      g.textAlign = "left";
      g.fillText(
        `${fmt(acresAll * smooth(clamp((t - 0.6) / 1.4)))} acres burned`,
        bx + 26 * u,
        by + 170 * u,
      );
      label(
        "NIFC · ACTIVE FIRES OVER 10 ACRES",
        bx + 26 * u,
        by + 206 * u,
        alpha("#ffffff", 0.55),
        10,
      );
      g.restore();
    }

    // Embers rising off the fire being visited.
    const i = Math.floor((t - OPEN + 0.4) / VISIT);
    if (i >= 0 && i < top.length) {
      const f = top[i];
      const lt = t - OPEN + 0.4 - i * VISIT;
      const p = m.project(f.geometry.coordinates);
      const rnd = seeded(i + 11);
      g.save();
      g.globalCompositeOperation = "lighter";
      for (let q = 0; q < (ctx.tier === "low" ? 30 : 70); q++) {
        const ph = (rnd() + t * (0.25 + rnd() * 0.3)) % 1;
        const x = p.x + (rnd() - 0.5) * 260 * u + Math.sin(ph * 6 + q) * 18 * u;
        const y = p.y + (rnd() - 0.3) * 120 * u - ph * 220 * u;
        g.globalAlpha = (1 - ph) * 0.8 * clamp((lt - 1.2) / 0.6);
        g.fillStyle = q % 3 ? ember : "#ffd27a";
        g.beginPath();
        g.arc(x, y, (1.5 + rnd() * 2.5) * u, 0, Math.PI * 2);
        g.fill();
      }
      g.restore();

      // The fire's card.
      const e = clamp((lt - 1.3) / 0.6) * (1 - clamp((lt - VISIT + 0.4) / 0.4));
      if (e > 0) {
        const cw = P ? w - 48 * u : 500 * u;
        const cx = P ? 24 * u : w - cw - 40 * u;
        const cy = P ? H * 0.62 : H * 0.26;
        const ch = 260 * u;
        const official = per.features.some(
          (pp) =>
            norm(pp.properties.poly_IncidentName ?? "") ===
            norm(f.properties.name),
        );
        g.save();
        g.globalAlpha = e;
        g.translate((1 - pop(e)) * 40 * u, 0);
        glass(h, cx, cy, cw, ch, {
          edge: f.properties.color,
          r: 24,
          a: 0.9,
          glow: 18,
        });
        label(
          `#${i + 1} · ${stateOf(f.properties.id) || "WILDFIRE"}`,
          cx + 26 * u,
          cy + 40 * u,
          ember,
          13,
        );
        riseText(
          h,
          `${f.properties.name.toUpperCase()} FIRE`,
          cx + 26 * u,
          cy + 98 * u,
          clamp((lt - 1.4) / 0.7),
          {
            size: 46,
            color: "#ffffff",
          },
        );
        g.textAlign = "left";
        g.font = `800 ${58 * u}px ${h.font.display}`;
        g.fillStyle = "#ffffff";
        g.shadowColor = ember;
        g.shadowBlur = 18 * u;
        g.fillText(
          fmt(f.properties.acres * smooth(clamp((lt - 1.5) / 1.2))),
          cx + 26 * u,
          cy + 170 * u,
        );
        g.shadowBlur = 0;
        const aw = g.measureText(fmt(f.properties.acres)).width;
        label(
          "ACRES",
          cx + 40 * u + aw,
          cy + 166 * u,
          alpha("#ffffff", 0.75),
          13,
        );
        g.fillStyle = f.properties.color;
        g.beginPath();
        g.arc(cx + 34 * u, cy + 206 * u, 7 * u, 0, Math.PI * 2);
        g.fill();
        label(
          CONTAIN[f.properties.contain ?? ""] ?? "ACTIVE",
          cx + 50 * u,
          cy + 211 * u,
          f.properties.color,
          12,
        );
        label(
          official
            ? "OFFICIAL NIFC PERIMETER"
            : "BURNED AREA TO SCALE · NO PERIMETER YET",
          cx + 26 * u,
          cy + 242 * u,
          alpha("#ffffff", 0.55),
          10,
        );
        sweep(h, cx, cy, cw, ch, (lt - 1.6) / 1.2, {
          color: ember,
          a: 0.2,
          r: 24,
        });
        g.restore();
      }
    }

    // Rank rail (list view): which of the five is on screen.
    if (list && top.length && t > OPEN - 0.6) {
      const rx = P ? 24 * u : 40 * u;
      const ry = P ? 30 * u : H - 60 * u - top.length * 40 * u;
      top.forEach((f, q) => {
        const on = q === i;
        const y = ry + q * 40 * u;
        g.globalAlpha = clamp((t - OPEN + 0.6 - q * 0.1) / 0.4);
        label(
          `${q + 1}`,
          rx,
          y + 24 * u,
          on ? ember : alpha("#ffffff", 0.45),
          on ? 16 : 13,
        );
        g.textAlign = "left";
        g.font = `${on ? 800 : 600} ${(on ? 22 : 18) * u}px ${h.font.display}`;
        g.fillStyle = on ? "#ffffff" : alpha("#ffffff", 0.55);
        g.fillText(
          `${f.properties.name} · ${fmt(f.properties.acres)} ac`,
          rx + 30 * u,
          y + 24 * u,
        );
      });
      g.globalAlpha = 1;
    }
  };

  if (!data || !per) return null;
  return <Hud draw={draw} />;
}
