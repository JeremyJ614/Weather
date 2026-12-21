"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { tvc } from "@/lib/tv/colors";
import { CONUS, useColors, useMapScene, useScene } from "../core";
import { ENGINE_SPECS, loadEngine, type EngineDrawn } from "./Engines";
import { Hud, alpha, rr, useClipLoop, type HudCtx } from "./video/clip";
import { glass, pop, riseText, smooth, sweep } from "./video/wow";

/** Seconds each engine holds the screen. */
export const ENGINE2_EACH = 4.2;
const clamp = (v: number) => Math.max(0, Math.min(1, v));

/** The middle of the biggest piece of the highest band on the map, for the "peak" pin. */
function peakOf(d: EngineDrawn): { at: [number, number]; band: number } | null {
  let best: { at: [number, number]; band: number; n: number } | null = null;
  for (const f of d.areas.features) {
    for (const poly of f.geometry.coordinates) {
      const ring = poly[0] ?? [];
      if (ring.length < 4) continue;
      const band = f.properties.band;
      if (
        best &&
        (band < best.band || (band === best.band && ring.length <= best.n))
      )
        continue;
      let x = 0;
      let y = 0;
      for (const [a, b] of ring) {
        x += a;
        y += b;
      }
      best = { at: [x / ring.length, y / ring.length], band, n: ring.length };
    }
  }
  return best && { at: best.at, band: best.band };
}

/**
 * Weather Engines II (owner W12G, 2026-12-21: a better cycling design). The engines' areas rise
 * out of the map as lit 3D terraces, one level per band, while the camera turns slowly; each engine
 * gets a title card, a legend with the bands on the map lit, a pin on its peak, and a reel down the
 * side showing which engine is up and what's next. Every change runs on the clip clock.
 */
export default function Engines2() {
  const ctx = useScene();
  const colors = useColors();
  const gold = tvc(colors, "tv:gold");
  const list = useMemo(
    () =>
      String(ctx.opt.e ?? "")
        .split(",")
        .map((k) => ENGINE_SPECS.find((x) => x.key === k))
        .filter((x): x is (typeof ENGINE_SPECS)[number] => !!x),
    [ctx.opt.e],
  );
  const [drawn, setDrawn] = useState<Record<string, EngineDrawn | null>>({});
  const all = list.every((s) => s.key in drawn);
  const shown = useMemo(() => list.filter((s) => drawn[s.key]), [list, drawn]);
  const cur = useRef(-1);
  const tNow = useRef(0);
  const cam = useRef<{ center: [number, number]; zoom: number } | null>(null);
  const peaks = useMemo(
    () => shown.map((s) => peakOf(drawn[s.key] as EngineDrawn)),
    [shown, drawn],
  );

  useEffect(() => {
    let live = true;
    for (const sp of list)
      loadEngine(sp.key, colors)
        .then((d) => live && setDrawn((m) => ({ ...m, [sp.key]: d })))
        .catch(() => live && setDrawn((m) => ({ ...m, [sp.key]: null })));
    return () => {
      live = false;
    };
  }, [list, colors]);

  useMapScene(
    (kit) => {
      if (!all) return;
      kit.src("tvx2", {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });
      kit.layer({
        id: "tvx2-x",
        type: "fill-extrusion",
        source: "tvx2",
        paint: {
          "fill-extrusion-color": ["get", "c"],
          "fill-extrusion-height": 0,
          "fill-extrusion-opacity": ctx.tier === "low" ? 0.55 : 0.72,
        },
      });
      kit.layer({
        id: "tvx2-g",
        type: "line",
        source: "tvx2",
        paint: {
          "line-color": ["get", "c"],
          "line-width": 10,
          "line-blur": 8,
          "line-opacity": 0.55,
        },
      });
      const us = kit.fit(
        CONUS,
        ctx.portrait ? { bottom: 0.36, top: 0.18 } : { right: 0.32, top: 0.16 },
      );
      cam.current = us;
      kit.shot({ ...us, pitch: 0, bearing: 0 });
      cur.current = -1;
      ctx.done();
      return () => {
        cam.current = null;
      };
    },
    [all],
  );

  useClipLoop(
    (sec) => {
      tNow.current = sec;
      const m = ctx.map as unknown as {
        getSource: (id: string) => { setData: (d: object) => void } | undefined;
        getLayer: (id: string) => unknown;
        setPaintProperty: (l: string, k: string, v: unknown) => void;
        jumpTo: (o: object) => void;
      } | null;
      if (!m || !cam.current || !shown.length || !m.getLayer("tvx2-x")) return;
      const i = Math.floor(sec / ENGINE2_EACH) % shown.length;
      const lt = sec % ENGINE2_EACH;
      if (i !== cur.current) {
        const d = drawn[shown[i].key] as EngineDrawn;
        m.getSource("tvx2")?.setData({
          type: "FeatureCollection",
          features: d.areas.features.map((f) => ({
            ...f,
            properties: {
              band: f.properties.band,
              c: d.colors[f.properties.band] ?? "#888",
            },
          })),
        });
        cur.current = i;
      }
      // The terraces rise in and sink out.
      const grow = ctx.calm
        ? 1
        : smooth(clamp(lt / 1.1)) *
          (1 - smooth(clamp((lt - ENGINE2_EACH + 0.5) / 0.5)));
      m.setPaintProperty("tvx2-x", "fill-extrusion-height", [
        "*",
        ["+", ["get", "band"], 1],
        26000 * grow,
      ]);
      m.setPaintProperty("tvx2-g", "line-opacity", 0.55 * grow);
      if (ctx.editing) return;
      const c = cam.current;
      m.jumpTo({
        ...c,
        zoom: c.zoom + (ctx.calm ? 0 : 0.15),
        pitch: ctx.calm ? 0 : ctx.tier === "low" ? 30 : 48,
        bearing: ctx.calm ? 0 : -14 + Math.sin(sec / 7) * 10,
      });
    },
    all && shown.length > 0,
  );

  const draw = (h0: HudCtx) => {
    if (!all || !shown.length) return;
    const h: HudCtx = { ...h0, u: h0.u * (h0.portrait ? 1.4 : 1.1) };
    const { g, w, u } = h;
    const H = h.h;
    const P = h.portrait;
    const t = tNow.current;
    const i = Math.floor(t / ENGINE2_EACH) % shown.length;
    const lt = t % ENGINE2_EACH;
    const sp = shown[i];
    const d = drawn[sp.key] as EngineDrawn;
    const e =
      smooth(clamp((lt - 0.15) / 0.5)) *
      (1 - smooth(clamp((lt - ENGINE2_EACH + 0.35) / 0.35)));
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
    const top = d.colors[d.colors.length - 1] ?? gold;

    // The engine card.
    const cw = P ? w - 48 * u : 500 * u;
    const cx = P ? 24 * u : w - cw - 40 * u;
    const cy = P ? H * 0.6 : 48 * u;
    const present = new Set(d.areas.features.map((f) => f.properties.band));
    const rows = d.labels.length;
    const ch = 200 * u + rows * 30 * u;
    g.save();
    g.globalAlpha = e;
    g.translate((1 - pop(e)) * 40 * u, 0);
    glass(h, cx, cy, cw, ch, { edge: top, r: 24, a: 0.9, glow: 16 });
    label(
      `STORMSYNC WEATHER ENGINE · ${i + 1} OF ${shown.length}`,
      cx + 26 * u,
      cy + 38 * u,
      gold,
      11,
    );
    riseText(
      h,
      sp.name.toUpperCase(),
      cx + 26 * u,
      cy + 94 * u,
      clamp((lt - 0.2) / 0.7),
      {
        size: sp.name.length > 20 ? 36 : 44,
        color: "#ffffff",
        glow: top,
      },
    );
    g.font = `500 ${18 * u}px ${h.font.body}`;
    g.fillStyle = alpha("#ffffff", 0.85);
    g.textAlign = "left";
    g.fillText(sp.sub, cx + 26 * u, cy + 132 * u, cw - 52 * u);
    // The legend, top band first, with the bands on the map lit.
    for (let q = rows - 1; q >= 0; q--) {
      const y = cy + 160 * u + (rows - 1 - q) * 30 * u;
      const on = present.has(q);
      const ee = clamp((lt - 0.5 - (rows - 1 - q) * 0.08) / 0.4);
      g.globalAlpha = e * ee * (on ? 1 : 0.4);
      rr(g, cx + 26 * u, y, 34 * u, 20 * u, 6 * u);
      g.fillStyle = d.colors[q];
      g.fill();
      if (on) {
        g.shadowColor = d.colors[q];
        g.shadowBlur = 12 * u;
        g.fill();
        g.shadowBlur = 0;
      }
      g.font = `${on ? 700 : 500} ${16 * u}px ${h.font.body}`;
      g.fillStyle = "#ffffff";
      g.fillText(d.labels[q], cx + 72 * u, y + 16 * u);
    }
    g.globalAlpha = e;
    if (!present.size)
      label(
        "NOTHING OUTLINED RIGHT NOW",
        cx + 26 * u,
        cy + ch - 20 * u,
        alpha("#ffffff", 0.6),
        11,
      );
    sweep(h, cx, cy, cw, ch, (lt - 0.4) / 1.2, { color: top, a: 0.18, r: 24 });
    g.restore();

    // The peak pin.
    const pk = peaks[i];
    const m = ctx.map as unknown as {
      project: (l: [number, number]) => { x: number; y: number };
    } | null;
    if (pk && m) {
      const pe =
        clamp((lt - 1.2) / 0.5) * (1 - clamp((lt - ENGINE2_EACH + 0.5) / 0.4));
      const p = m.project(pk.at);
      const c = d.colors[pk.band] ?? gold;
      g.save();
      g.globalAlpha = pe;
      const lift = 70 * u;
      g.strokeStyle = alpha("#ffffff", 0.8);
      g.lineWidth = 2 * u;
      g.beginPath();
      g.moveTo(p.x, p.y);
      g.lineTo(p.x, p.y - lift);
      g.stroke();
      g.beginPath();
      g.arc(p.x, p.y, (6 + 10 * ((t * 1.3) % 1)) * u, 0, Math.PI * 2);
      g.strokeStyle = alpha(c, 1 - ((t * 1.3) % 1));
      g.stroke();
      const txt = `PEAK · ${d.labels[pk.band].toUpperCase()}`;
      g.font = `700 ${12 * u}px ${h.font.mono}`;
      const tw = g.measureText(txt).width * 1.2 + 28 * u;
      glass(h, p.x - tw / 2, p.y - lift - 34 * u, tw, 32 * u, {
        edge: c,
        r: 16,
        a: 0.9,
      });
      label(txt, p.x, p.y - lift - 13 * u, "#ffffff", 12, "center");
      g.restore();
    }

    // The reel: every engine in the cycle, the current one lit.
    if (shown.length > 1) {
      const rx = P ? 24 * u : 40 * u;
      const ry = P ? 40 * u : H - 50 * u - shown.length * 32 * u;
      shown.forEach((s, q) => {
        const on = q === i;
        const y = ry + q * 32 * u;
        g.globalAlpha = on ? 1 : 0.55;
        if (on) {
          const k = clamp(lt / ENGINE2_EACH);
          rr(g, rx, y + 22 * u, 140 * u, 3 * u, 1.5 * u);
          g.fillStyle = alpha("#ffffff", 0.2);
          g.fill();
          rr(g, rx, y + 22 * u, 140 * u * k, 3 * u, 1.5 * u);
          g.fillStyle = gold;
          g.fill();
        }
        g.textAlign = "left";
        g.font = `${on ? 800 : 600} ${(on ? 19 : 15) * u}px ${h.font.display}`;
        g.fillStyle = on ? "#ffffff" : alpha("#ffffff", 0.8);
        g.fillText(s.name, rx, y + 16 * u);
      });
      g.globalAlpha = 1;
    }
  };

  if (!all) return null;
  return <Hud draw={draw} />;
}
