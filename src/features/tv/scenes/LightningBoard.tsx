"use client";

import { useEffect, useMemo } from "react";
import { pick } from "@/lib/colors/registry";
import type { LiveBoard } from "@/lib/lightning/boardLive";
import { LT_BANDS, ltBand } from "@/lib/lightning/style";
import { STATE_NAME } from "@/lib/map/areas";
import {
  asBoard,
  asPace,
  asTop,
  lightningBeats,
  rowAt,
  type Countdown,
} from "@/lib/tv/beats";
import { tvc } from "@/lib/tv/colors";
import { useColors, useFeed, useScene } from "../core";
import { Empty, useDone } from "./PlaceKit";
import { Hud, alpha, rr, stamp, type HudCtx } from "./video/clip";
import {
  fitFrame,
  into,
  onFrame,
  stage,
  tag,
  useLand,
  type Box,
  type Frame,
} from "./video/kit";
import {
  bolt,
  flash,
  glass,
  mix,
  motes,
  pop,
  riseText,
  seeded,
  smooth,
  sparks,
  sweep,
} from "./video/wow";

/**
 * Lightning Leaderboard (Jay's Social Corner, redesigned 2026-12-15 at the owner's ask): the last
 * few hours of lightning replay over a dark country while the strike count climbs, then the camera
 * flies state to state counting down the leaders, each lit on the map, a bolt and a flash for
 * number one, the same for counties, and a finale at the most intense spot. The numbers are
 * ESTIMATES from NOAA's strike density bands (see `lib/lightning/board.ts`) and the clip says so.
 * Options: states, counties or both; top 3, 5 or 10; pace.
 */

type Area = [number, number, number, number];
const UNIT: Frame = { x: 0, y: 0, k: 1 };
const fmt = (n: number) => Math.round(n).toLocaleString("en-US");

/** A box around a point or a box, at least `min` wide, padded by `pad` of its size. */
function around(b: Area, pad: number, min: number): Area {
  const cx = (b[0] + b[2]) / 2;
  const cy = (b[1] + b[3]) / 2;
  const w = Math.max(min, (b[2] - b[0]) * (1 + pad));
  const h = Math.max(min * 0.6, (b[3] - b[1]) * (1 + pad));
  return [cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2];
}

/** A camera between two areas: the middle glides, the size changes evenly in scale. */
function blend(a: Area, b: Area, k: number): Area {
  const t = smooth(k);
  const ca = [(a[0] + a[2]) / 2, (a[1] + a[3]) / 2];
  const cb = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
  const wa = a[2] - a[0];
  const wb = b[2] - b[0];
  const ha = a[3] - a[1];
  const hb = b[3] - b[1];
  const w = wa * (wb / wa) ** t;
  const h = ha * (hb / ha) ** t;
  const cx = mix(ca[0], cb[0], t);
  const cy = mix(ca[1], cb[1], t);
  return [cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2];
}

type Shot = { at: number; area: Area; len: number };
function cameraAt(shots: Shot[], sec: number): Area {
  let cur = shots[0].area;
  for (let i = 1; i < shots.length; i++) {
    const s = shots[i];
    if (sec < s.at) break;
    cur = blend(cur, s.area, (sec - s.at) / s.len);
    if (sec >= s.at + s.len) cur = s.area;
  }
  return cur;
}

type Spot = { x: number; y: number; c: number };

export default function LightningBoard() {
  const ctx = useScene();
  const colors = useColors();
  const top = asTop(ctx.opt.top);
  const board = asBoard(ctx.opt.board);
  const pace = asPace(ctx.opt.speed);
  const B = useMemo(() => lightningBeats(top, board, pace), [top, board, pace]);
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
      sub: `The last ${hoursOf(data)} hours, counted down`,
    });
    // ctx.title is stable for this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  const bands = useMemo(
    () => LT_BANDS.map((b) => pick(colors, `lt:${b.key}`, b.color)),
    [colors],
  );
  const prep = useMemo(() => {
    if (!data || !land) return null;
    // Every lit cell in the map's own units, brightest first.
    const [bw, bs, be, bn] = data.box;
    const dLon = (be - bw) / data.heat.w;
    const dLat = (bn - bs) / data.heat.h;
    const cells: Spot[] = [];
    for (let i = 0; i + 1 < data.heat.c.length; i += 2) {
      const idx = data.heat.c[i];
      const [x, y] = onFrame(
        UNIT,
        bw + ((idx % data.heat.w) + 0.5) * dLon,
        bn - (Math.floor(idx / data.heat.w) + 0.5) * dLat,
      );
      cells.push({ x, y, c: data.heat.c[i + 1] });
    }
    cells.sort((a, b) => b.c - a.c);
    // Hot spots for flickers and bolts: the brightest cells, kept apart from each other.
    const full = land.box;
    const apart = (full[2] - full[0]) * 0.035;
    const spots: Spot[] = [];
    for (const c of cells) {
      if (spots.length >= 18) break;
      if (spots.every((s) => Math.hypot(s.x - c.x, s.y - c.y) > apart))
        spots.push(c);
    }
    // The glow, drawn once in the map's own units and laid under the camera every frame.
    const S = 3000 / (full[2] - full[0]);
    const pad = (full[2] - full[0]) * 0.04;
    const cv = document.createElement("canvas");
    cv.width = Math.ceil((full[2] - full[0] + 2 * pad) * S);
    cv.height = Math.ceil((full[3] - full[1] + 2 * pad) * S);
    const q = cv.getContext("2d");
    if (q) {
      const sprites = bands.map((col) => {
        const s = document.createElement("canvas");
        s.width = s.height = 64;
        const sq = s.getContext("2d");
        if (sq) {
          const gr = sq.createRadialGradient(32, 32, 0, 32, 32, 32);
          gr.addColorStop(0, alpha(col, 1));
          gr.addColorStop(0.3, alpha(col, 0.6));
          gr.addColorStop(1, alpha(col, 0));
          sq.fillStyle = gr;
          sq.fillRect(0, 0, 64, 64);
        }
        return s;
      });
      q.globalCompositeOperation = "lighter";
      // One cell's real size on the map, so neighbouring glows melt into one field.
      const [ax, ay] = onFrame(UNIT, -97, 38);
      const [bx2, by2] = onFrame(UNIT, -97 + dLon, 38 + dLat);
      const cell = Math.hypot(bx2 - ax, by2 - ay) * S;
      for (let i = cells.length - 1; i >= 0; i--) {
        const c = cells[i];
        const r = Math.max(3, cell * (1.1 + c.c * 0.035));
        q.globalAlpha = Math.min(0.8, 0.16 + c.c * 0.04);
        const b = LT_BANDS.findIndex((t) => t.key === ltBand(c.c).key);
        q.drawImage(
          sprites[b],
          (c.x - full[0] + pad) * S - r,
          (c.y - full[1] + pad) * S - r,
          2 * r,
          2 * r,
        );
      }
    }
    const heat = { cv, S, pad };
    const boxOf = (st: string): Area | null =>
      (land.shapes.get(st)?.box as Area | undefined) ?? null;
    const whole = around(full, 0.06, 0);
    const minW = (full[2] - full[0]) * 0.2;
    const states = data.states.slice(0, top);
    const counties = data.counties.slice(0, top);
    // Where the storms are: the top states together, or the brightest spots.
    const busy = states
      .slice(0, 3)
      .map((s) => boxOf(s.st))
      .filter((b): b is Area => !!b);
    const storm: Area = busy.length
      ? around(
          [
            Math.min(...busy.map((b) => b[0])),
            Math.min(...busy.map((b) => b[1])),
            Math.max(...busy.map((b) => b[2])),
            Math.max(...busy.map((b) => b[3])),
          ],
          0.35,
          minW * 1.6,
        )
      : whole;
    const wild = data.wild ? onFrame(UNIT, data.wild.lon, data.wild.lat) : null;
    // The camera's path: whole country, the storms, each state as it is called, then the spot.
    const shots: Shot[] = [{ at: 0, area: whole, len: 1 }];
    shots.push({ at: B.push, area: storm, len: 1.1 });
    const follow = (c: Countdown | null, rows: { st: string }[]) => {
      if (!c) return;
      rows.forEach((r, i) => {
        const b = boxOf(r.st);
        if (b)
          shots.push({
            at: rowAt(c, i + 1, top) - 0.25,
            area: around(b, 0.9, minW),
            len: 0.75,
          });
      });
      shots.push({ at: c.end - 0.2, area: storm, len: 0.6 });
    };
    follow(B.states, states);
    follow(B.counties, counties);
    if (wild)
      shots.push({
        at: B.finale,
        area: around([wild[0], wild[1], wild[0], wild[1]], 0, minW * 1.7),
        len: 1.3,
      });
    shots.sort((a, b) => a.at - b.at);
    const cum: number[] = [];
    data.series.reduce((a, s, i) => (cum[i] = a + s.strikes), 0);
    return { heat, spots, shots, states, counties, wild, cum, boxOf };
  }, [data, land, top, B, bands]);

  if (!data || !land || !prep)
    return failed || noLand ? (
      <Empty
        title="The leaderboard is unavailable"
        text="NOAA's lightning frames did not answer just now."
      />
    ) : null;

  const accent = tvc(colors, "tv:vid:edge");
  const flashC = tvc(colors, "tv:vl:flash");
  const hours = hoursOf(data);
  const quiet = data.total < 50;
  const fromMs = Date.parse(data.from);
  const toMs = Date.parse(data.to);
  const sumAll = prep.cum.at(-1) || 1;

  /** The fraction of the window's strikes seen by replay progress `p`. */
  const seen = (p: number) => {
    const n = prep.cum.length;
    if (!n) return p;
    const at = p * (n - 1);
    const i = Math.floor(at);
    const lo = prep.cum[i] ?? 0;
    const hi = prep.cum[Math.min(n - 1, i + 1)] ?? lo;
    return mix(lo, hi, at - i) / sumAll;
  };

  const drawMap = (h: HudCtx, map: Box) => {
    const { g, u, sec } = h;
    const area = cameraAt(prep.shots, sec);
    const f = fitFrame(map, area);
    const replayP = Math.min(1, (sec - B.replay) / (B.push - B.replay));
    g.save();
    rr(g, map.x, map.y, map.w, map.h, 28 * u);
    g.clip();
    const sea = g.createLinearGradient(0, map.y, 0, map.y + map.h);
    sea.addColorStop(0, "#03060d");
    sea.addColorStop(1, "#070c18");
    g.fillStyle = sea;
    g.fillRect(map.x, map.y, map.w, map.h);
    // The land, then the state being called lit in the accent.
    g.save();
    g.translate(f.x, f.y);
    g.scale(f.k, f.k);
    g.fillStyle = "#0b1322";
    g.fill(land!.path);
    const focus = focusState(sec);
    if (focus) {
      const sh = land!.shapes.get(focus.st);
      if (sh) {
        const a = Math.min(1, (sec - focus.at + 0.3) / 0.4);
        g.fillStyle = alpha(accent, 0.16 * a);
        g.fill(sh.path);
        g.shadowColor = accent;
        g.shadowBlur = 18 * u;
        g.lineWidth = (3 * u) / f.k;
        g.strokeStyle = alpha(accent, 0.95 * a);
        g.stroke(sh.path);
        g.shadowBlur = 0;
      }
    }
    g.lineJoin = "round";
    g.lineWidth = (1.2 * u) / f.k;
    g.strokeStyle = alpha("#7aa2ff", 0.34);
    g.stroke(land!.path);
    g.restore();
    // The lightning's glow, building through the replay and breathing after.
    const H0 = prep.heat;
    const lvl =
      sec < B.push
        ? 0.2 + 0.8 * seen(Math.max(0, replayP))
        : 0.92 + 0.08 * Math.sin(sec * 3.1);
    g.save();
    g.globalCompositeOperation = "lighter";
    g.globalAlpha = lvl;
    const fx = land!.box;
    g.drawImage(
      H0.cv,
      f.x + (fx[0] - H0.pad) * f.k,
      f.y + (fx[1] - H0.pad) * f.k,
      (H0.cv.width / H0.S) * f.k,
      (H0.cv.height / H0.S) * f.k,
    );
    g.restore();
    // Flickers: hot spots wink white at seeded moments, more often where it is brightest.
    const rnd = seeded(Math.floor(sec * 12.5));
    g.save();
    g.globalCompositeOperation = "lighter";
    prep.spots.forEach((s) => {
      if (rnd() > 0.12 + s.c * 0.012) return;
      const x = f.x + s.x * f.k;
      const y = f.y + s.y * f.k;
      const r = (10 + 16 * rnd()) * u;
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, "rgba(255,255,255,0.95)");
      gr.addColorStop(0.4, alpha(flashC, 0.5));
      gr.addColorStop(1, alpha(flashC, 0));
      g.fillStyle = gr;
      g.fillRect(x - r, y - r, 2 * r, 2 * r);
    });
    g.restore();
    // Bolts into the hottest spots during the replay.
    prep.spots.slice(0, 4).forEach((s, i) => {
      const at = B.replay + (0.5 + i * 0.75) * ((B.push - B.replay) / 3.4);
      const x = f.x + s.x * f.k;
      const y = f.y + s.y * f.k;
      bolt(h, [x - 30 * u, map.y - 10 * u], [x, y], sec - at, {
        seed: 11 + i,
        color: flashC,
        width: 2.6,
      });
    });
    // Number one of each board: a bolt from the top of the map into the state.
    for (const c of [B.states, B.counties]) {
      if (!c) continue;
      const rows = c === B.states ? prep.states : prep.counties;
      const b = rows[0] ? prep.boxOf(rows[0].st) : null;
      if (!b) continue;
      const cx = f.x + ((b[0] + b[2]) / 2) * f.k;
      const cy = f.y + ((b[1] + b[3]) / 2) * f.k;
      bolt(h, [cx + 40 * u, map.y - 10 * u], [cx, cy], sec - c.lead, {
        seed: c === B.states ? 41 : 43,
        color: flashC,
        width: 4,
        life: 1.1,
      });
    }
    // The finale's spot: rings and a bolt.
    if (prep.wild && sec > B.finale) {
      const x = f.x + prep.wild[0] * f.k;
      const y = f.y + prep.wild[1] * f.k;
      const age = sec - B.finale - 1.1;
      bolt(h, [x - 50 * u, map.y - 10 * u], [x, y], age, {
        seed: 77,
        color: flashC,
        width: 4.4,
        life: 1.2,
      });
      for (let i = 0; i < 3; i++) {
        const k = ((sec - B.finale - 1.2 + i * 0.5) % 1.5) / 1.5;
        if (sec - B.finale < 1.2 || k < 0) continue;
        g.save();
        g.globalAlpha = (1 - k) * 0.9;
        g.beginPath();
        g.arc(x, y, (8 + k * 70) * u, 0, Math.PI * 2);
        g.lineWidth = 3 * u;
        g.strokeStyle = accent;
        g.stroke();
        g.restore();
      }
      sparks(h, x, y, age - 0.1, { seed: 5, color: flashC, n: 34, reach: 140 });
    }
    // A soft edge so the map sits in its glass.
    const edge = g.createRadialGradient(
      map.x + map.w / 2,
      map.y + map.h / 2,
      Math.min(map.w, map.h) * 0.4,
      map.x + map.w / 2,
      map.y + map.h / 2,
      Math.max(map.w, map.h) * 0.75,
    );
    edge.addColorStop(0, "rgba(0,0,0,0)");
    edge.addColorStop(1, "rgba(0,0,0,0.55)");
    g.fillStyle = edge;
    g.fillRect(map.x, map.y, map.w, map.h);
    g.restore();
    rr(g, map.x, map.y, map.w, map.h, 28 * u);
    g.lineWidth = 2 * u;
    g.strokeStyle = alpha(accent, 0.35);
    g.stroke();

    // The replay's clock, the climbing count and the hours as lit bars along the bottom.
    const p = Math.max(0, Math.min(1, replayP));
    const clock = stamp(mix(fromMs, toMs, p), "America/Chicago");
    const pad = 22 * u;
    tag(h, `LAST ${hours} HOURS`, map.x + pad, map.y + pad + 14 * u, {
      color: alpha(h.ink, 0.75),
    });
    tag(
      h,
      `${clock.time.toUpperCase()} CT`,
      map.x + pad,
      map.y + pad + 40 * u,
      {
        size: 20,
        color: "#fff",
      },
    );
    // The count moves up into the map's corner once the replay is done.
    const corner = into(sec, B.push + 0.4, 0.5);
    g.save();
    g.globalAlpha = corner;
    g.textAlign = "right";
    g.textBaseline = "alphabetic";
    g.font = `800 ${46 * u}px ${h.font.display}`;
    g.shadowColor = flashC;
    g.shadowBlur = 18 * u;
    g.fillStyle = "#fff";
    g.fillText(fmt(data.total), map.x + map.w - pad, map.y + pad + 40 * u);
    g.shadowBlur = 0;
    tag(h, "ESTIMATED STRIKES", map.x + map.w - pad, map.y + pad + 64 * u, {
      align: "right",
      size: 13,
    });
    g.restore();
    const n = data.series.length;
    if (n > 1) {
      const maxS = Math.max(1, ...data.series.map((s) => s.strikes));
      const bx = map.x + pad;
      const bw = map.w - 2 * pad;
      const by = map.y + map.h - pad;
      const bh = 54 * u;
      const step = bw / n;
      data.series.forEach((s, i) => {
        const lit = (i + 1) / n <= p + 1e-6 || sec >= B.push;
        const hh = Math.max(3 * u, (s.strikes / maxS) * bh);
        g.save();
        g.globalAlpha = lit ? 0.95 : 0.22;
        if (lit) {
          g.shadowColor = flashC;
          g.shadowBlur = 10 * u;
        }
        rr(g, bx + i * step + step * 0.18, by - hh, step * 0.64, hh, 3 * u);
        g.fillStyle = lit ? flashC : alpha(h.ink, 0.5);
        g.fill();
        g.restore();
      });
      if (sec < B.push) {
        g.save();
        g.fillStyle = "#fff";
        g.shadowColor = "#fff";
        g.shadowBlur = 12 * u;
        g.fillRect(bx + bw * p - 1.5 * u, by - bh - 8 * u, 3 * u, bh + 12 * u);
        g.restore();
      }
    }
  };

  /** The state the camera is on now, and when it was called. */
  const focusState = (sec: number) => {
    for (const c of [B.counties, B.states]) {
      if (!c || sec < c.from - 0.3 || sec > c.end) continue;
      const rows = c === B.states ? prep.states : prep.counties;
      for (let r = 1; r <= rows.length; r++) {
        const at = rowAt(c, r, top);
        if (sec >= at - 0.3) return { st: rows[r - 1].st, at };
      }
    }
    return null;
  };

  const drawBoard = (
    h: HudCtx,
    box: Box,
    c: Countdown,
    rows: { name: string; sub: string; v: number; st: string }[],
    head: string,
  ) => {
    const { g, u, sec } = h;
    const out = into(sec, c.end, 0.4);
    const inn = into(sec, c.from - 0.3, 0.3);
    if (inn <= 0 || out >= 1) return;
    g.save();
    g.globalAlpha = inn * (1 - out);
    g.translate(-out * 60 * u, (1 - inn) * 30 * u);
    tag(h, head, box.x, box.y + 20 * u, { size: 17, color: accent });
    const lead = rows[0]?.v || 1;
    const headH = 40 * u;
    const gap = 10 * u;
    const rowH = Math.min(118 * u, (box.h - headH) / top - gap);
    rows.forEach((r, i) => {
      const rank = i + 1;
      const at = rowAt(c, rank, top);
      const k = Math.min(1, (sec - at) / 0.5);
      if (k <= 0) return;
      const y = box.y + headH + i * (rowH + gap);
      const isLead = rank === 1;
      const now = focusState(sec)?.at === at;
      const s = pop(k);
      g.save();
      g.globalAlpha *= Math.min(1, k * 1.6);
      g.translate(box.x + box.w / 2, y + rowH / 2);
      g.scale(mix(0.86, 1, s), mix(0.86, 1, s));
      g.translate(-(box.x + box.w / 2), -(y + rowH / 2));
      glass(h, box.x, y, box.w, rowH, {
        edge: isLead ? accent : now ? alpha(accent, 0.8) : alpha(h.ink, 0.3),
        a: 0.82,
        r: 18,
        glow: isLead ? 26 : now ? 12 : 0,
        tint: isLead ? "#2a2110" : "#121a2b",
      });
      // The rank, big, in its own column.
      const rankW = rowH * 0.95;
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.font = `800 ${rowH * 0.62}px ${h.font.display}`;
      g.fillStyle = isLead ? accent : alpha(h.ink, 0.82);
      if (isLead) {
        g.shadowColor = accent;
        g.shadowBlur = 16 * u;
      }
      g.fillText(String(rank), box.x + rankW / 2 + 6 * u, y + rowH * 0.54);
      g.shadowBlur = 0;
      // The bar fills toward the leader's count.
      const bx = box.x + rankW + 10 * u;
      const bw = box.w - rankW - 24 * u;
      const fill = smooth(Math.min(1, (sec - at - 0.1) / 0.8));
      rr(g, bx, y + rowH - 16 * u, bw, 6 * u, 3 * u);
      g.fillStyle = alpha(h.ink, 0.1);
      g.fill();
      rr(
        g,
        bx,
        y + rowH - 16 * u,
        Math.max(6 * u, bw * (r.v / lead) * fill),
        6 * u,
        3 * u,
      );
      const bar = g.createLinearGradient(bx, 0, bx + bw, 0);
      bar.addColorStop(0, alpha(flashC, 0.5));
      bar.addColorStop(1, isLead ? accent : flashC);
      g.fillStyle = bar;
      g.fill();
      // The name and what is under it.
      g.textAlign = "left";
      g.textBaseline = "alphabetic";
      g.font = `800 ${rowH * 0.36}px ${h.font.display}`;
      g.fillStyle = "#fff";
      g.fillText(r.name, bx, y + rowH * 0.46);
      g.font = `700 ${Math.max(11, (rowH / u) * 0.14) * u}px ${h.font.mono}`;
      g.letterSpacing = `${1.5 * u}px`;
      g.fillStyle = alpha(h.ink, 0.62);
      g.fillText(r.sub, bx, y + rowH * 0.7);
      g.letterSpacing = "0px";
      // The count, counting up as the row lands.
      g.textAlign = "right";
      g.font = `800 ${rowH * 0.4}px ${h.font.display}`;
      g.fillStyle = isLead ? accent : "#fff";
      g.fillText(
        fmt(r.v * smooth(Math.min(1, (sec - at) / 0.9))),
        box.x + box.w - 16 * u,
        y + rowH * 0.48,
      );
      sweep(h, box.x, y, box.w, rowH, (sec - at) / 0.7, {
        r: 18,
        a: isLead ? 0.4 : 0.22,
      });
      g.restore();
      if (isLead)
        sparks(h, box.x + rankW / 2 + 6 * u, y + rowH / 2, sec - at - 0.05, {
          seed: 9,
          color: accent,
          n: 30,
          reach: 150,
        });
    });
    g.restore();
  };

  const draw = (h: HudCtx) => {
    const { g, w: W, h: H, u, sec } = h;
    stage(h, accent);
    motes(h, flashC, { n: 30, a: 0.25 });
    const tall = h.portrait;
    const m = (tall ? 40 : 80) * u;
    const top0 = H * (tall ? 0.19 : 0.24);
    const map: Box = tall
      ? { x: m, y: top0, w: W - 2 * m, h: H * 0.34 }
      : { x: m, y: top0, w: W * 0.56 - m, h: H * 0.92 - top0 };
    const list: Box = tall
      ? {
          x: m,
          y: map.y + map.h + 26 * u,
          w: W - 2 * m,
          h: H * 0.92 - (map.y + map.h + 26 * u),
        }
      : {
          x: W * 0.56 + 30 * u,
          y: top0,
          w: W * 0.44 - 30 * u - m,
          h: H * 0.92 - top0,
        };
    g.save();
    g.globalAlpha = into(sec, 0, 0.8);
    drawMap(h, map);
    g.restore();
    if (B.states)
      drawBoard(
        h,
        list,
        B.states,
        prep.states.map((s) => ({
          name: STATE_NAME[s.st] ?? s.st,
          sub: `${s.counties} ${s.counties === 1 ? "COUNTY" : "COUNTIES"} LIT`,
          v: s.strikes,
          st: s.st,
        })),
        `TOP ${prep.states.length} STATES`,
      );
    if (B.counties)
      drawBoard(
        h,
        list,
        B.counties,
        prep.counties.map((c) => ({
          name: c.name,
          sub: (STATE_NAME[c.st] ?? c.st).toUpperCase(),
          v: c.strikes,
          st: c.st,
        })),
        `TOP ${prep.counties.length} COUNTIES`,
      );
    // Before the countdown: the hours replay with the count climbing, big, under the map.
    const open = into(sec, 0.3, 0.5) * (1 - into(sec, B.push + 0.4, 0.4));
    if (open > 0) {
      const p = Math.max(
        0,
        Math.min(1, (sec - B.replay) / (B.push - B.replay)),
      );
      const cy = list.y + Math.min(list.h * 0.42, 300 * u);
      const ox = tall ? W / 2 : list.x + list.w / 2;
      g.save();
      g.globalAlpha = open;
      riseText(
        h,
        quiet ? "A quiet few hours" : `${hours} hours of lightning`,
        ox,
        cy - 150 * u,
        into(sec, 0.3, 1.2),
        { size: tall ? 60 : 56, color: "#fff", glow: flashC, align: "center" },
      );
      g.textAlign = "center";
      g.textBaseline = "alphabetic";
      g.font = `800 ${(tall ? 150 : 132) * u}px ${h.font.display}`;
      g.shadowColor = flashC;
      g.shadowBlur = 40 * u;
      const big = g.createLinearGradient(0, cy - 120 * u, 0, cy);
      big.addColorStop(0, "#ffffff");
      big.addColorStop(1, flashC);
      g.fillStyle = big;
      g.fillText(fmt(data.total * seen(p)), ox, cy);
      g.shadowBlur = 0;
      tag(h, "ESTIMATED STRIKES SO FAR", ox, cy + 44 * u, {
        size: 18,
        align: "center",
        color: alpha(h.ink, 0.8),
      });
      g.restore();
    }
    // The finale card.
    const fin = into(sec, B.finale + 0.4, 0.6);
    if (fin > 0) {
      const cw = list.w;
      const ch = Math.min(list.h, 470 * u);
      const cy = list.y + (tall ? 0 : (list.h - ch) / 2) + (1 - fin) * 40 * u;
      g.save();
      g.globalAlpha = fin;
      glass(h, list.x, cy, cw, ch, { edge: accent, a: 0.88, glow: 30, r: 26 });
      const px = list.x + 30 * u;
      tag(h, quiet ? "QUIET SKIES" : "MOST INTENSE SPOT", px, cy + 46 * u, {
        color: accent,
        size: 17,
      });
      const place = quiet
        ? "Very little lightning"
        : data.wild
          ? (data.wildPlace ?? "Offshore")
          : `${fmt(data.total)} strikes`;
      riseText(h, place, px, cy + 112 * u, into(sec, B.finale + 0.6, 1), {
        size: place.length > 26 ? 40 : 52,
        color: "#fff",
        glow: flashC,
      });
      if (data.wild && !quiet) {
        const band = ltBand(data.wild.cls);
        const col = bands[LT_BANDS.findIndex((b) => b.key === band.key)];
        g.font = `800 ${20 * u}px ${h.font.mono}`;
        const label = `${band.label.toUpperCase()} BAND`;
        const lw = g.measureText(label).width + 36 * u;
        rr(g, px, cy + 136 * u, lw, 40 * u, 20 * u);
        g.fillStyle = alpha(col, 0.2);
        g.fill();
        g.lineWidth = 2 * u;
        g.strokeStyle = col;
        g.stroke();
        tag(h, label, px + 18 * u, cy + 163 * u, { color: col, size: 17 });
      }
      tag(
        h,
        `${fmt(data.total)} STRIKES · LAST ${hours} HOURS · LOWER 48 AND NEARBY WATERS`,
        px,
        cy + ch - 62 * u,
        {
          size: 13,
          color: alpha(h.ink, 0.8),
        },
      );
      tag(
        h,
        "ESTIMATED FROM NOAA STRIKE DENSITY BANDS, NOT A FLASH COUNT",
        px,
        cy + ch - 34 * u,
        {
          size: 12,
        },
      );
      // Three numbers across the card: the leaders and the busiest quarter hour.
      const peak = data.series.reduce(
        (a, x) => (x.strikes > a.strikes ? x : a),
        data.series[0] ?? { t: data.to, strikes: 0 },
      );
      const cells = [
        {
          k: "TOP STATE",
          v: data.states[0]
            ? (STATE_NAME[data.states[0].st] ?? data.states[0].st)
            : "None",
          n: data.states[0] ? fmt(data.states[0].strikes) : "",
        },
        {
          k: "TOP COUNTY",
          v: data.counties[0]
            ? `${data.counties[0].name}, ${data.counties[0].st}`
            : "None",
          n: data.counties[0] ? fmt(data.counties[0].strikes) : "",
        },
        {
          k: "BUSIEST 15 MIN",
          v: `${stamp(Date.parse(peak.t), "America/Chicago").time} CT`,
          n: fmt(peak.strikes),
        },
      ];
      const sy = cy + 210 * u;
      const sw = (cw - 60 * u) / 3;
      cells.forEach((c, i) => {
        const a = into(sec, B.finale + 1.4 + i * 0.25, 0.5);
        if (a <= 0) return;
        const x = px + i * sw;
        g.save();
        g.globalAlpha *= a;
        if (i) {
          g.fillStyle = alpha(h.ink, 0.14);
          g.fillRect(x - 14 * u, sy, 2 * u, 112 * u);
        }
        tag(h, c.k, x, sy + 18 * u, { size: 12, color: accent });
        g.textAlign = "left";
        g.textBaseline = "alphabetic";
        let fs = 26;
        g.font = `800 ${fs * u}px ${h.font.display}`;
        while (fs > 15 && g.measureText(c.v).width > sw - 24 * u) {
          fs -= 1;
          g.font = `800 ${fs * u}px ${h.font.display}`;
        }
        g.fillStyle = "#fff";
        g.fillText(c.v, x, sy + 56 * u);
        g.font = `800 ${34 * u}px ${h.font.display}`;
        g.fillStyle = flashC;
        g.shadowColor = flashC;
        g.shadowBlur = 12 * u;
        g.fillText(c.n, x, sy + 100 * u);
        g.restore();
      });
      sweep(h, list.x, cy, cw, ch, (sec - B.finale - 0.6) / 1, { r: 26 });
      g.restore();
    }
    // Number one: the whole picture flashes with the bolt.
    if (B.states) flash(h, B.states.lead + 0.08, flashC, 0.42, 0.3);
    if (B.counties) flash(h, B.counties.lead + 0.08, flashC, 0.42, 0.3);
    flash(h, B.finale + 1.18, flashC, 0.5, 0.36);
  };
  return <Hud draw={draw} />;
}

function hoursOf(d: LiveBoard) {
  return Math.max(
    1,
    Math.round((Date.parse(d.to) - Date.parse(d.from)) / 3_600_000 + 0.25),
  );
}
