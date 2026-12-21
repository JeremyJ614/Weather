"use client";

import { useMemo, useRef } from "react";
import { PRODUCTS, resilientTileUrl } from "@/lib/radar/products";
import { RADAR_QR } from "@/lib/social/qr";
import { tvc } from "@/lib/tv/colors";
import { CONUS, useColors, useFeed, useMapScene, useScene } from "../core";
import { Hud, alpha, rr, useClipLoop, type HudCtx } from "./video/clip";
import { glass, pop, riseText, smooth, sweep } from "./video/wow";

type W = {
  id: string;
  event: string;
  area: string;
  states?: string[];
  sent: string;
  expires: string;
  sender: string;
  color?: string;
  pds?: boolean;
  tags?: string[];
};
type Con = { total: number; band: { label: string; color: string } };
type Geo = {
  type: "FeatureCollection";
  features: {
    geometry: GeoJSON.Geometry;
    properties: { event: string; fill: string };
  }[];
};

const SEVERE =
  /Tornado|Severe Thunderstorm|Flash Flood|Extreme Wind|Hurricane|Storm Surge|Blizzard|Ice Storm|Snow Squall/;
const short = (e: string) =>
  e.replace(/ Warning$/, "").replace("Severe Thunderstorm", "Severe T-Storm");
const counties = (a: string, n: number) => {
  const l = a.split(/;\s*/).map((x) => x.replace(/,\s*[A-Z]{2}$/, ""));
  return l.slice(0, n).join(", ") + (l.length > n ? ` +${l.length - n}` : "");
};
const clamp = (v: number) => Math.max(0, Math.min(1, v));
const TICK = 3.6;

function bbox(g: GeoJSON.Geometry): [number, number, number, number] {
  let w = 180,
    s = 90,
    e = -180,
    n = -90;
  const walk = (c: unknown): void => {
    if (typeof (c as number[])[0] === "number") {
      const [x, y] = c as number[];
      w = Math.min(w, x);
      e = Math.max(e, x);
      s = Math.min(s, y);
      n = Math.max(n, y);
    } else (c as unknown[]).forEach(walk);
  };
  walk((g as { coordinates: unknown }).coordinates);
  return [w, s, e, n];
}

/**
 * Breaking Coverage II (owner W12G, 2026-12-21: a second design for the coverage wall and its
 * three layouts). A network control room look painted on the clip clock: a breaking slab with a
 * light sweep and a live clock, warning polygons that breathe on the map over radar, a count
 * board by warning type, the storm to watch with a countdown ring of its minutes left, the
 * SSWXCon gauge, the radar QR, and a ticker that slides in each new warning.
 */
export default function BreakingWall2() {
  const ctx = useScene();
  const colors = useColors();
  const layout = String(ctx.opt.layout ?? "wall");
  const zoom = String(ctx.opt.zoom ?? (layout === "storm" ? "storm" : "us"));
  const head = String(ctx.opt.head ?? "").trim();
  const showRadar = ctx.opt.radar !== "off";
  const { data: list } = useFeed<{ items: W[] }>("/api/warnings", 60_000);
  const { data: geo } = useFeed<Geo>("/api/maps/geo?k=warnings", 60_000);
  const { data: con } = useFeed<Con>("/api/sswxcon", 120_000);
  const red = tvc(colors, "tv:live");
  const gold = tvc(colors, "tv:gold");
  const torC = tvc(colors, "tv:vr:tornado");
  const flood = tvc(colors, "tv:vr:flood");
  const tNow = useRef(0);
  const ready = useRef(false);

  const severe = useMemo(
    () =>
      (list?.items ?? []).filter(
        (w) => SEVERE.test(w.event) && /Warning|Emergency/.test(w.event),
      ),
    [list],
  );
  const ticker = useMemo(
    () => [...severe].sort((a, b) => b.sent.localeCompare(a.sent)).slice(0, 14),
    [severe],
  );
  const top = severe[0] ?? null;
  const n = {
    tor: severe.filter((w) => /Tornado/.test(w.event)).length,
    svr: severe.filter((w) => /Severe Thunderstorm/.test(w.event)).length,
    ff: severe.filter((w) => /Flash Flood/.test(w.event)).length,
  };
  const other = severe.length - n.tor - n.svr - n.ff;
  const headline =
    head ||
    (n.tor >= 3
      ? `${n.tor} Tornado Warnings in Effect`
      : severe.length
        ? `${severe.length} Severe Warnings in Effect`
        : "Severe Weather Coverage");

  useMapScene(
    (kit) => {
      if (!geo) return;
      if (showRadar) {
        const p = PRODUCTS.find((x) => x.id === "n0q") ?? PRODUCTS[0];
        kit.src("bw2-r", {
          type: "raster",
          tiles: [resilientTileUrl(p, Math.floor(Date.now() / 300_000), "")],
          tileSize: 256,
        });
        kit.layer({
          id: "bw2-r",
          type: "raster",
          source: "bw2-r",
          paint: { "raster-opacity": 0.82, "raster-fade-duration": 0 },
        });
      }
      kit.src("bw2-w", { type: "geojson", data: geo });
      kit.layer({
        id: "bw2-wf",
        type: "fill",
        source: "bw2-w",
        paint: { "fill-color": ["get", "fill"], "fill-opacity": 0.2 },
      });
      kit.layer({
        id: "bw2-wg",
        type: "line",
        source: "bw2-w",
        paint: {
          "line-color": ["get", "fill"],
          "line-width": 12,
          "line-blur": 9,
          "line-opacity": 0.55,
        },
      });
      kit.layer({
        id: "bw2-wl",
        type: "line",
        source: "bw2-w",
        paint: { "line-color": ["get", "fill"], "line-width": 2.4 },
      });
      const worst = geo.features[0];
      const pad = ctx.portrait
        ? { top: 0.2, bottom: 0.4 }
        : layout === "lower"
          ? { bottom: 0.22, top: 0.16 }
          : layout === "radar"
            ? { top: 0.18, bottom: 0.18, right: 0.2 }
            : { top: 0.18, right: 0.36, bottom: 0.18 };
      const box: [number, number, number, number] =
        zoom === "storm" && worst
          ? (() => {
              const [w, s, e, nn] = bbox(worst.geometry);
              return [w - 1.2, s - 0.8, e + 1.2, nn + 0.8];
            })()
          : CONUS;
      const cam = kit.fit(box, pad);
      kit.shot(
        { ...cam, pitch: 8 },
        {
          ...cam,
          zoom: cam.zoom + 0.25,
          pitch: ctx.tier === "high" ? 36 : 20,
          bearing: -6,
        },
      );
      ready.current = true;
      ctx.done();
      return () => {
        ready.current = false;
      };
    },
    [geo, zoom, layout, showRadar, colors],
  );

  // The polygons breathe.
  useClipLoop((sec) => {
    tNow.current = sec;
    const m = ctx.map as unknown as {
      getLayer: (id: string) => unknown;
      setPaintProperty: (l: string, k: string, v: number) => void;
    } | null;
    if (!m || !ready.current || ctx.calm || !m.getLayer("bw2-wg")) return;
    const b = 0.5 + 0.5 * Math.sin(sec * 3.2);
    m.setPaintProperty("bw2-wg", "line-opacity", 0.3 + 0.45 * b);
    m.setPaintProperty("bw2-wf", "fill-opacity", 0.14 + 0.12 * b);
  }, !!geo);

  const draw = (h0: HudCtx) => {
    if (!geo) return;
    const h: HudCtx = { ...h0, u: h0.u * (h0.portrait ? 1.4 : 1.1) };
    const { g, w, u } = h;
    const H = h.h;
    const t = tNow.current;
    const P = h.portrait;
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

    // A thin red frame that pulses, the "we're live" cue.
    const pulse = 0.5 + 0.5 * Math.sin(t * 2.4);
    g.save();
    g.strokeStyle = alpha(red, 0.35 + 0.35 * pulse);
    g.lineWidth = 4 * u;
    g.shadowColor = red;
    g.shadowBlur = 24 * u;
    g.strokeRect(2 * u, 2 * u, w - 4 * u, H - 4 * u);
    g.restore();

    // The breaking slab.
    const bx = P ? 20 * u : 36 * u;
    const by = P ? 24 * u : 30 * u;
    const bw = w - bx * 2;
    const bh = P ? 132 * u : 96 * u;
    const kin = smooth(t / 0.7);
    g.save();
    g.globalAlpha = kin;
    glass(h, bx, by, bw, bh, { edge: red, r: 18, a: 0.9, glow: 20 });
    const tagW = (P ? 200 : 230) * u;
    rr(g, bx, by, tagW, P ? 56 * u : bh, 18 * u);
    const grd = g.createLinearGradient(bx, by, bx + tagW, by + bh);
    grd.addColorStop(0, red);
    grd.addColorStop(1, alpha(red, 0.7));
    g.fillStyle = grd;
    g.fill();
    g.beginPath();
    g.arc(bx + 30 * u, P ? by + 28 * u : by + bh / 2, 7 * u, 0, Math.PI * 2);
    g.fillStyle = `rgba(255,255,255,${0.5 + 0.5 * pulse})`;
    g.fill();
    g.font = `900 ${(P ? 30 : 38) * u}px ${h.font.display}`;
    g.textAlign = "left";
    g.fillStyle = "#ffffff";
    g.fillText("BREAKING", bx + 48 * u, P ? by + 40 * u : by + bh / 2 + 13 * u);
    const hx = P ? bx + 24 * u : bx + tagW + 26 * u;
    const hy = P ? by + 108 * u : by + bh / 2 + 15 * u;
    riseText(h, headline.toUpperCase(), hx, hy, clamp((t - 0.3) / 0.8), {
      size: P ? 36 : 44,
      color: "#ffffff",
    });
    const clock = new Date()
      .toLocaleTimeString("en-US", {
        hour: "numeric",
        minute: "2-digit",
        second: "2-digit",
      })
      .toUpperCase();
    label(
      `● LIVE ${clock}`,
      bx + bw - 24 * u,
      P ? by + 38 * u : by + bh / 2 + 6 * u,
      alpha("#ffffff", 0.9),
      P ? 13 : 15,
      "right",
    );
    sweep(h, bx, by, bw, bh, ((t * 0.25) % 1.4) - 0.2, {
      color: "#ffffff",
      a: 0.12,
      r: 18,
    });
    g.restore();

    // The ticker.
    const ty = H - (P ? 96 : 78) * u;
    const th = (P ? 64 : 52) * u;
    g.save();
    g.globalAlpha = kin;
    glass(h, bx, ty, bw, th, { edge: alpha(gold, 0.7), r: 14, a: 0.92 });
    const tl = severe.length ? `${severe.length} WARNINGS` : "ALL CLEAR";
    g.font = `700 ${14 * u}px ${h.font.mono}`;
    const lw = g.measureText(tl).width * 1.2 + 40 * u;
    rr(g, bx, ty, lw, th, 14 * u);
    g.fillStyle = severe.length ? red : tvc(colors, "tv:clear");
    g.fill();
    label(tl, bx + lw / 2, ty + th / 2 + 5 * u, "#ffffff", 14, "center");
    g.save();
    g.beginPath();
    g.rect(bx + lw, ty, bw - lw, th);
    g.clip();
    if (ticker.length) {
      const k = Math.floor(t / TICK) % ticker.length;
      const it = ticker[k];
      const lt = (t % TICK) / TICK;
      const e = smooth(lt * 6) * (1 - smooth((lt - 0.9) * 10));
      const ix = bx + lw + 24 * u + (1 - e) * 60 * u;
      g.globalAlpha = kin * e;
      const c = it.color ?? red;
      g.fillStyle = c;
      g.fillRect(ix, ty + 14 * u, 5 * u, th - 28 * u);
      g.font = `800 ${(P ? 24 : 24) * u}px ${h.font.display}`;
      g.textAlign = "left";
      g.fillStyle = c;
      const ev = short(it.event).toUpperCase();
      g.fillText(ev, ix + 18 * u, ty + th / 2 + 9 * u);
      const ew = g.measureText(ev).width;
      g.font = `500 ${(P ? 18 : 20) * u}px ${h.font.body}`;
      g.fillStyle = "#ffffff";
      const at = new Date(it.sent)
        .toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })
        .toUpperCase();
      g.fillText(
        `${counties(it.area, P ? 2 : 4)}${it.states?.length ? `, ${it.states.slice(0, 3).join(" ")}` : ""} · ${at}`,
        ix + 32 * u + ew,
        ty + th / 2 + 8 * u,
      );
    } else {
      g.font = `500 ${20 * u}px ${h.font.body}`;
      g.fillStyle = "#ffffff";
      g.textAlign = "left";
      g.fillText(
        "No severe warnings in effect right now.",
        bx + lw + 24 * u,
        ty + th / 2 + 7 * u,
      );
    }
    g.restore();
    g.restore();
    if (layout === "lower") return;

    // The right column (landscape) or the lower deck (portrait).
    const colW = P ? bw : Math.min(470 * u, w * 0.33);
    const cx = P ? bx : bx + bw - colW;
    let cy = P ? H * 0.56 : by + bh + 22 * u;
    const card = (
      hh: number,
      edge: string,
      delay: number,
      body: (x: number, y: number) => void,
    ) => {
      const e = clamp((t - delay) / 0.6);
      if (e <= 0) {
        cy += hh + 16 * u;
        return;
      }
      g.save();
      g.globalAlpha = e;
      g.translate((1 - pop(e)) * 40 * u, 0);
      glass(h, cx, cy, colW, hh, { edge, r: 20, a: 0.9, glow: 12 });
      body(cx + 22 * u, cy);
      g.restore();
      cy += hh + 16 * u;
    };

    // The count board.
    if (layout !== "radar" || !P) {
      const rows: [string, number, string][] = [
        ["TORNADO", n.tor, torC],
        ["SEVERE T-STORM", n.svr, gold],
        ["FLASH FLOOD", n.ff, flood],
        ["OTHER", other, "#b7bccb"],
      ];
      card(118 * u, alpha("#ffffff", 0.5), 0.8, (x, y) => {
        const cw = (colW - 44 * u) / 4;
        rows.forEach(([lab, v, c], q) => {
          const xx = x + q * cw;
          g.textAlign = "center";
          g.font = `800 ${50 * u}px ${h.font.display}`;
          g.fillStyle = v ? "#ffffff" : alpha("#ffffff", 0.35);
          g.shadowColor = c;
          g.shadowBlur = v ? 16 * u : 0;
          g.fillText(
            String(Math.round(v * smooth(clamp((t - 1) / 1.2)))),
            xx + cw / 2,
            y + 62 * u,
          );
          g.shadowBlur = 0;
          g.fillStyle = c;
          g.fillRect(xx + cw * 0.2, y + 76 * u, cw * 0.6, 3 * u);
          label(lab, xx + cw / 2, y + 100 * u, c, 9.5, "center");
        });
      });
    }

    // The storm to watch.
    if (top && layout !== "radar") {
      const c = top.color ?? red;
      const big = layout === "storm";
      const hh = (big ? 250 : 206) * u;
      card(hh, c, 1.2, (x, y) => {
        label("STORM TO WATCH", x, y + 34 * u, c, 13);
        if (top.pds && Math.sin(t * 6) > -0.3) {
          g.font = `700 ${12 * u}px ${h.font.mono}`;
          const pw = g.measureText("PDS").width + 30 * u;
          rr(
            g,
            cx + colW - 22 * u - pw - 110 * u,
            y + 18 * u,
            pw,
            24 * u,
            12 * u,
          );
          g.fillStyle = tvc(colors, "tv:vid:pds");
          g.fill();
          label(
            "PDS",
            cx + colW - 22 * u - pw / 2 - 110 * u,
            y + 35 * u,
            "#ffffff",
            12,
            "center",
          );
        }
        g.textAlign = "left";
        g.font = `800 ${40 * u}px ${h.font.display}`;
        g.fillStyle = "#ffffff";
        g.shadowColor = c;
        g.shadowBlur = 16 * u;
        g.fillText(short(top.event).toUpperCase(), x, y + 82 * u);
        g.shadowBlur = 0;
        g.font = `500 ${19 * u}px ${h.font.body}`;
        g.fillStyle = alpha("#ffffff", 0.88);
        {
          const full = counties(top.area, big ? 5 : 3);
          let a = full;
          while (a.length > 4 && g.measureText(a).width > colW - 190 * u)
            a = a.slice(0, -2);
          g.fillText(a === full ? a : `${a.trimEnd()}…`, x, y + 116 * u);
        }
        let tx = x;
        g.font = `700 ${11 * u}px ${h.font.mono}`;
        for (const tag of (top.tags ?? []).slice(0, 3)) {
          const tw = g.measureText(tag.toUpperCase()).width * 1.2 + 22 * u;
          if (tx + tw > cx + colW - 130 * u) break;
          rr(g, tx, y + 134 * u, tw, 26 * u, 13 * u);
          g.strokeStyle = alpha(c, 0.8);
          g.lineWidth = 1.5 * u;
          g.stroke();
          label(
            tag.toUpperCase(),
            tx + tw / 2,
            y + 152 * u,
            "#ffffff",
            11,
            "center",
          );
          tx += tw + 8 * u;
        }
        label(
          `NWS ${top.sender}`.toUpperCase().slice(0, 34),
          x,
          y + hh - 22 * u,
          alpha("#ffffff", 0.6),
          11,
        );
        // Minutes left, as a ring.
        const left = Math.max(
          0,
          (Date.parse(top.expires) - Date.now()) / 60_000,
        );
        const life = Math.max(
          15,
          (Date.parse(top.expires) - Date.parse(top.sent)) / 60_000,
        );
        const rx = cx + colW - 70 * u;
        const ry = y + hh - 74 * u;
        g.lineCap = "round";
        g.lineWidth = 9 * u;
        g.strokeStyle = alpha("#ffffff", 0.12);
        g.beginPath();
        g.arc(rx, ry, 44 * u, 0, Math.PI * 2);
        g.stroke();
        g.strokeStyle = c;
        g.beginPath();
        g.arc(
          rx,
          ry,
          44 * u,
          -Math.PI / 2,
          -Math.PI / 2 +
            Math.PI * 2 * clamp(left / life) * smooth(clamp((t - 1.4) / 1)),
        );
        g.stroke();
        g.textAlign = "center";
        g.font = `800 ${30 * u}px ${h.font.display}`;
        g.fillStyle = "#ffffff";
        const hrs = left >= 100;
        g.fillText(String(Math.round(hrs ? left / 60 : left)), rx, ry + 8 * u);
        label(
          hrs ? "HRS LEFT" : "MIN LEFT",
          rx,
          ry + 26 * u,
          alpha("#ffffff", 0.7),
          8.5,
          "center",
        );
      });
    }

    // The SSWXCon gauge and the QR, side by side.
    if (layout === "wall" || layout === "storm" || (layout === "radar" && !P)) {
      const hh = 150 * u;
      card(hh, con?.band.color ?? gold, 1.6, (x, y) => {
        if (con) {
          const gx = x + 70 * u;
          const gy = y + 92 * u;
          g.lineCap = "round";
          g.lineWidth = 12 * u;
          g.strokeStyle = alpha("#ffffff", 0.12);
          g.beginPath();
          g.arc(gx, gy, 54 * u, Math.PI * 0.8, Math.PI * 2.2);
          g.stroke();
          g.strokeStyle = con.band.color;
          g.shadowColor = con.band.color;
          g.shadowBlur = 14 * u;
          g.beginPath();
          g.arc(
            gx,
            gy,
            54 * u,
            Math.PI * 0.8,
            Math.PI * 0.8 +
              Math.PI *
                1.4 *
                clamp(con.total / 100) *
                smooth(clamp((t - 1.8) / 1.2)),
          );
          g.stroke();
          g.shadowBlur = 0;
          g.textAlign = "center";
          g.font = `800 ${40 * u}px ${h.font.display}`;
          g.fillStyle = "#ffffff";
          g.fillText(
            String(Math.round(con.total * smooth(clamp((t - 1.8) / 1.2)))),
            gx,
            gy + 12 * u,
          );
          label("SSWXCON", gx, y + 30 * u, alpha("#ffffff", 0.7), 11, "center");
          label(
            con.band.label.toUpperCase(),
            x + 150 * u,
            y + 82 * u,
            con.band.color,
            14,
          );
          label(
            "THREAT SCORE",
            x + 150 * u,
            y + 104 * u,
            alpha("#ffffff", 0.6),
            10,
          );
        }
        // QR to the live radar.
        const q = 104 * u;
        const qx = cx + colW - 22 * u - q;
        const qy = y + 18 * u;
        rr(g, qx - 6 * u, qy - 6 * u, q + 12 * u, q + 12 * u, 10 * u);
        g.fillStyle = "#ffffff";
        g.fill();
        const cell = q / RADAR_QR.length;
        g.fillStyle = "#000000";
        RADAR_QR.forEach((row, yy) =>
          [...row].forEach((ch, xx) => {
            if (ch === "1")
              g.fillRect(
                qx + xx * cell,
                qy + yy * cell,
                cell + 0.5,
                cell + 0.5,
              );
          }),
        );
        label(
          "LIVE RADAR",
          qx + q / 2,
          y + hh - 12 * u,
          alpha("#ffffff", 0.75),
          9,
          "center",
        );
      });
    }
  };

  if (!geo) return null;
  return <Hud draw={draw} />;
}
