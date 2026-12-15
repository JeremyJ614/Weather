"use client";

import { useEffect } from "react";
import { pick } from "@/lib/colors/registry";
import type { LiveBoard } from "@/lib/lightning/boardLive";
import { LT_BANDS, ltBand } from "@/lib/lightning/style";
import { STATE_NAME } from "@/lib/map/areas";
import { tvc } from "@/lib/tv/colors";
import { useColors, useFeed, useScene } from "../core";
import { Empty, useDone } from "./PlaceKit";
import { Hud, alpha, ease, rr, stamp, type HudCtx } from "./video/clip";
import {
  drawLand,
  fitFrame,
  into,
  onFrame,
  plate,
  stage,
  stageBox,
  useLand,
  type Box,
  type Frame,
  type Land,
} from "./video/kit";

/**
 * Lightning Leaderboard (Jay's Social Corner, list W3): the states and counties with the most
 * lightning in the last few hours, counted down from tenth to first like a playoff scoreboard,
 * with a glowing heat map, the hours as a sparkline and the most intense spot of the window. The
 * numbers are ESTIMATES from NOAA's strike density bands (see `lib/lightning/board.ts`), and the
 * screen says so. Drawn on one canvas.
 */
export const LIGHTNING_BOARD_CLIP = 15;
const fmt = (n: number) => Math.round(n).toLocaleString("en-US");

function sprite(color: string) {
  const cv = document.createElement("canvas");
  cv.width = cv.height = 64;
  const q = cv.getContext("2d");
  if (q) {
    const g = q.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, alpha(color, 1));
    g.addColorStop(0.3, alpha(color, 0.6));
    g.addColorStop(1, alpha(color, 0));
    q.fillStyle = g;
    q.fillRect(0, 0, 64, 64);
  }
  return cv;
}

const heats = new WeakMap<LiveBoard, { key: string; cv: HTMLCanvasElement }>();
/** The lit cells, drawn once for the map's size and laid on every frame. */
function heatFor(h: HudCtx, f: Frame, map: Box, d: LiveBoard, bands: string[]) {
  const key = `${Math.round(map.w)}x${Math.round(map.h)}|${f.k.toFixed(3)}|${bands.join()}|${h.u.toFixed(3)}`;
  const hit = heats.get(d);
  if (hit && hit.key === key) return hit.cv;
  // A margin all round: the glow of a cell on the coast spills past the land's own box.
  const pad = Math.ceil(40 * h.u);
  const cv = document.createElement("canvas");
  cv.width = Math.ceil(map.w) + 2 * pad;
  cv.height = Math.ceil(map.h) + 2 * pad;
  const q = cv.getContext("2d");
  if (q) {
    const sprites = bands.map(sprite);
    const unit: Frame = { x: 0, y: 0, k: 1 };
    const [bw, bs, , bn] = d.box;
    const dLon = (d.box[2] - bw) / d.heat.w;
    const dLat = (bn - bs) / d.heat.h;
    q.globalCompositeOperation = "lighter";
    for (let i = 0; i + 1 < d.heat.c.length; i += 2) {
      const idx = d.heat.c[i];
      const c = d.heat.c[i + 1];
      const lon = bw + ((idx % d.heat.w) + 0.5) * dLon;
      const lat = bn - (Math.floor(idx / d.heat.w) + 0.5) * dLat;
      const [ux, uy] = onFrame(unit, lon, lat);
      const x = f.x + ux * f.k - map.x + pad;
      const y = f.y + uy * f.k - map.y + pad;
      const r = (3.4 + c * 0.42) * h.u;
      q.globalAlpha = Math.min(1, 0.3 + c * 0.045);
      const b = LT_BANDS.findIndex((t) => t.key === ltBand(c).key);
      q.drawImage(sprites[b], x - r, y - r, 2 * r, 2 * r);
    }
  }
  heats.set(d, { key, cv });
  return cv;
}

export default function LightningBoard() {
  const ctx = useScene();
  const colors = useColors();
  const { data, failed } = useFeed<LiveBoard>(
    "/api/tv/lightning-board",
    600_000,
  );
  const { land, failed: noLand } = useLand();
  useDone((!!data && !!land) || failed || noLand);
  useEffect(() => {
    if (!data) return;
    ctx.title({
      kick: "Lightning leaderboard",
      title: "Lightning|Leaderboard",
      sub: "The states and counties with the most lightning, last few hours",
    });
    // ctx.title is stable for this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);
  if (!data || !land)
    return failed || noLand ? (
      <Empty
        title="The leaderboard is unavailable"
        text="NOAA's lightning frames did not answer just now."
      />
    ) : null;

  const accent = tvc(colors, "tv:vid:edge");
  const panel = tvc(colors, "tv:vid:panel");
  const flash = tvc(colors, "tv:vl:flash");
  const bands = LT_BANDS.map((b) => pick(colors, `lt:${b.key}`, b.color));
  const hours = Math.max(
    1,
    Math.round(
      (Date.parse(data.to) - Date.parse(data.from)) / 3_600_000 + 0.25,
    ),
  );
  const end = stamp(Date.parse(data.to), "America/Chicago");
  const states = data.states.slice(0, 10);
  const counties = data.counties.slice(0, 10);
  const topS = states[0]?.strikes ?? 1;
  const topC = counties[0]?.strikes ?? 1;
  const quiet = data.total < 50;

  const list = (
    h: HudCtx,
    box: Box,
    head: string,
    rows: { name: string; sub: string; v: number }[],
    top: number,
    t0: number,
  ) => {
    const { g, u, sec } = h;
    const n = rows.length;
    const hh = 40 * u;
    const rowH = Math.min(70 * u, (box.h - hh - 8 * u) / 10);
    g.save();
    g.textBaseline = "alphabetic";
    g.textAlign = "left";
    g.font = `800 ${24 * u}px ${h.font.display}`;
    g.letterSpacing = `${3 * u}px`;
    g.fillStyle = accent;
    g.globalAlpha = into(sec, t0 - 0.4, 0.6);
    g.fillText(head, box.x, box.y + 26 * u);
    g.letterSpacing = "0px";
    g.restore();
    rows.forEach((r, i) => {
      // Counted down: tenth place arrives first, the leader last.
      const at = t0 + (n - 1 - i) * 0.34 + (i === 0 ? 0.35 : 0);
      const a = into(sec, at, 0.5);
      if (a <= 0) return;
      const y = box.y + hh + i * rowH + (1 - a) * 22 * u;
      const lead = i === 0;
      const bw = box.w - 62 * u;
      g.save();
      g.globalAlpha = a;
      plate(h, box.x, y, box.w, rowH - 6 * u, {
        panel,
        edge: lead ? accent : alpha(h.ink, 0.28),
        a: 0.86,
        r: 14,
        glow: lead && sec > at + 0.3,
      });
      // The rank.
      g.textAlign = "center";
      g.font = `800 ${(rowH - 6 * u) * 0.62}px ${h.font.display}`;
      g.fillStyle = lead ? accent : alpha(h.ink, 0.7);
      g.fillText(String(i + 1), box.x + 30 * u, y + (rowH - 6 * u) * 0.7);
      // The bar, growing in, behind the name.
      const grow = into(sec, at + 0.1, 0.9);
      const barX = box.x + 62 * u;
      const bar = Math.max(4 * u, (bw - 10 * u) * (r.v / top) * grow);
      rr(g, barX, y + 6 * u, bar, rowH - 18 * u, 10 * u);
      const grad = g.createLinearGradient(barX, 0, barX + bar, 0);
      grad.addColorStop(0, alpha(lead ? accent : flash, 0.18));
      grad.addColorStop(1, alpha(lead ? accent : flash, lead ? 0.78 : 0.5));
      g.fillStyle = grad;
      g.fill();
      // The name and the count.
      g.textAlign = "left";
      g.font = `800 ${(rowH - 6 * u) * 0.46}px ${h.font.display}`;
      g.fillStyle = "#fff";
      g.fillText(r.name, barX + 14 * u, y + (rowH - 6 * u) * 0.56);
      g.font = `700 ${Math.max(12, (rowH / u) * 0.2) * u}px ${h.font.mono}`;
      g.fillStyle = alpha(h.ink, 0.62);
      g.fillText(r.sub, barX + 14 * u, y + (rowH - 6 * u) * 0.86);
      g.textAlign = "right";
      g.font = `800 ${(rowH - 6 * u) * 0.5}px ${h.font.display}`;
      g.fillStyle = "#fff";
      g.fillText(
        fmt(r.v * ease(Math.min(1, (sec - at) / 1.2))),
        box.x + box.w - 16 * u,
        y + (rowH - 6 * u) * 0.62,
      );
      g.restore();
    });
  };

  const draw = (h: HudCtx) => {
    const { g, w: W, h: H, u, sec } = h;
    stage(h, accent);
    const B = stageBox(h, {
      top: h.portrait ? 0.2 : 0.25,
      bottom: h.portrait ? 0.93 : 0.92,
    });
    const aspect = (land as Land).box[2] - (land as Land).box[0];
    const ah = (land as Land).box[3] - (land as Land).box[1];
    const ratio = aspect / ah;
    // Wide: the map and its sparkline on the left, two lists beside. Tall: the map above, lists below.
    const mapW = h.portrait ? Math.min(B.w, B.h * 0.3 * ratio) : B.w * 0.36;
    const mapH = mapW / ratio;
    const map: Box = h.portrait
      ? { x: B.x + (B.w - mapW) / 2, y: B.y, w: mapW, h: mapH }
      : { x: B.x, y: B.y, w: mapW, h: mapH };
    const f = fitFrame(map, (land as Land).box);
    g.save();
    g.globalAlpha = into(sec, 0, 0.9);
    drawLand(h, f, land as Land, {
      fill: alpha("#0b1220", 0.96),
      line: alpha("#7aa2ff", 0.4),
      glow: alpha(accent, 0.12),
    });
    g.restore();
    const heat = heatFor(h, f, map, data, bands);
    g.save();
    g.globalAlpha = into(sec, 0.5, 1.6);
    g.globalCompositeOperation = "lighter";
    const pd = Math.ceil(40 * u);
    g.drawImage(heat, map.x - pd, map.y - pd, heat.width, heat.height);
    g.restore();

    // The hours as a sparkline, drawn left to right, with the total beside it.
    const sk: Box = h.portrait
      ? { x: B.x, y: map.y + map.h + 18 * u, w: B.w, h: 86 * u }
      : { x: map.x, y: map.y + map.h + 28 * u, w: map.w, h: 120 * u };
    const maxS = Math.max(1, ...data.series.map((s) => s.strikes));
    const sp = into(sec, 2, 3);
    g.save();
    g.globalAlpha = into(sec, 1.8, 0.6);
    g.save();
    g.beginPath();
    g.rect(sk.x - 4 * u, sk.y - 10 * u, (sk.w + 8 * u) * sp, sk.h + 20 * u);
    g.clip();
    g.beginPath();
    data.series.forEach((s, i) => {
      const x = sk.x + (i / Math.max(1, data.series.length - 1)) * sk.w;
      const y = sk.y + sk.h - (s.strikes / maxS) * (sk.h - 16 * u);
      if (i === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    });
    g.lineWidth = 4 * u;
    g.lineJoin = "round";
    g.strokeStyle = flash;
    g.shadowColor = flash;
    g.shadowBlur = 14 * u;
    g.stroke();
    g.shadowBlur = 0;
    g.lineTo(sk.x + sk.w, sk.y + sk.h);
    g.lineTo(sk.x, sk.y + sk.h);
    g.closePath();
    const fill = g.createLinearGradient(0, sk.y, 0, sk.y + sk.h);
    fill.addColorStop(0, alpha(flash, 0.3));
    fill.addColorStop(1, alpha(flash, 0));
    g.fillStyle = fill;
    g.fill();
    g.restore();
    g.textBaseline = "alphabetic";
    g.font = `700 ${14 * u}px ${h.font.mono}`;
    g.letterSpacing = `${1.5 * u}px`;
    g.fillStyle = alpha(h.ink, 0.65);
    g.textAlign = "left";
    g.fillText(`LAST ${hours} HOURS`, sk.x, sk.y + sk.h + 22 * u);
    g.textAlign = "right";
    g.fillText(
      `ENDING ${end.time.toUpperCase()} CT`,
      sk.x + sk.w,
      sk.y + sk.h + 22 * u,
    );
    g.letterSpacing = "0px";
    g.restore();

    // The two lists.
    const gap = 26 * u;
    const lists = h.portrait
      ? {
          y: sk.y + sk.h + 56 * u,
          h: B.y + B.h - (sk.y + sk.h + 56 * u) - 128 * u,
          x: B.x,
          w: B.w,
        }
      : {
          y: B.y,
          h: B.h - 96 * u,
          x: map.x + map.w + 36 * u,
          w: B.x + B.w - (map.x + map.w + 36 * u),
        };
    const lw = (lists.w - gap) / 2;
    list(
      h,
      { x: lists.x, y: lists.y, w: lw, h: lists.h },
      "STATES",
      states.map((s) => ({
        name: STATE_NAME[s.st] ?? s.st,
        sub: `${s.counties} COUNTIES`,
        v: s.strikes,
      })),
      topS,
      2.2,
    );
    list(
      h,
      { x: lists.x + lw + gap, y: lists.y, w: lw, h: lists.h },
      "COUNTIES",
      counties.map((c) => ({
        name: c.name,
        sub: c.st,
        v: c.strikes,
      })),
      topC,
      2.2,
    );

    // The most intense spot, and the honest label.
    const foot = into(sec, 6.8, 0.8);
    g.save();
    g.globalAlpha = foot;
    const fy = H - (h.portrait ? 206 : 112) * u;
    const fw = Math.min(W - 2 * B.x, 980 * u);
    plate(h, (W - fw) / 2, fy, fw, 96 * u, {
      panel,
      edge: accent,
      a: 0.94,
      r: 22,
      glow: true,
    });
    g.textBaseline = "alphabetic";
    g.textAlign = "center";
    g.fillStyle = "#fff";
    g.font = `800 ${30 * u}px ${h.font.display}`;
    g.fillText(
      quiet
        ? "Quiet skies: very little lightning over the lower 48"
        : data.wild
          ? `Most intense: ${data.wildPlace ?? "offshore"} · ${ltBand(data.wild.cls).label} band`
          : `${fmt(data.total)} estimated strikes`,
      W / 2,
      fy + 34 * u,
    );
    g.font = `700 ${14 * u}px ${h.font.mono}`;
    g.letterSpacing = `${1.5 * u}px`;
    g.fillStyle = alpha(h.ink, 0.7);
    g.fillText(
      "ESTIMATED FROM NOAA STRIKE DENSITY BANDS, NOT A FLASH COUNT",
      W / 2,
      fy + 58 * u,
    );
    g.fillText(
      `${fmt(data.total)} STRIKES OVER THE LOWER 48 AND NEARBY WATERS`,
      W / 2,
      fy + 80 * u,
    );
    g.letterSpacing = "0px";
    g.restore();
  };
  return <Hud draw={draw} />;
}
