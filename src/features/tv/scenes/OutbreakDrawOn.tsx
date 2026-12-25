"use client";

import { useEffect, useMemo } from "react";
import { tvc } from "@/lib/tv/colors";
import { useColors, useScene } from "../core";
import { Empty, useDone } from "./PlaceKit";
import { Hud, alpha, ease, rr, type HudCtx } from "./video/clip";
import {
  fitFrame,
  into,
  ping,
  plate,
  span,
  splitStage,
  stageBox,
  stage,
  tag,
  title,
  useLand,
} from "./video/kit";
import {
  dayOfYear,
  outbreakOf,
  partOf,
  scaleOf,
  schedule,
  spanLabel,
  superOf,
} from "./video/outbreak";
import { useOutbreakGround } from "./video/outbreakGround";
import { seasonYear, sourceKick, useSeason } from "./video/season";

/**
 * Outbreak Track Draw-On (Jay's Social Corner, upgrade list Z2 04): the year's busiest tornado
 * day, zoomed in. Every track is drawn on along its real path, west to east, in its strength
 * color with a bright head, the strong ones ringed; a tally counts up by strength and the last
 * beat names the strongest and longest and what the day cost.
 */
export const OUTBREAK_CLIP = 16;
const INTRO = 0.6;
const T0 = 1.4;
const T1 = 11.2;
const CARD_AT = 12.4;

export default function OutbreakDrawOn() {
  const ctx = useScene();
  const colors = useColors();
  // The busiest day of a season, or one of the two Super Outbreaks (several days of one year).
  const sup = superOf(ctx.opt.pick);
  const year = useMemo(
    () => sup?.year ?? seasonYear(String(ctx.opt.year ?? "auto")),
    [ctx.opt.year, sup],
  );
  const { land, failed: noLand } = useLand();
  const { season, failed } = useSeason(year, sup ?? undefined);
  const ob = useMemo(
    () =>
      season
        ? outbreakOf(
            season,
            sup
              ? {
                  from: dayOfYear(year, sup.from),
                  to: dayOfYear(year, sup.to),
                }
              : undefined,
          )
        : null,
    [season, sup, year],
  );
  const built = useMemo(() => {
    if (!ob || !land) return null;
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const t of ob.tracks)
      for (const p of t.polys)
        for (const [x, y] of p) {
          x0 = Math.min(x0, x);
          y0 = Math.min(y0, y);
          x1 = Math.max(x1, x);
          y1 = Math.max(y1, y);
        }
    const landW = land.box[2] - land.box[0];
    const pad = Math.max(x1 - x0, y1 - y0) * 0.14;
    x0 -= pad;
    x1 += pad;
    y0 -= pad;
    y1 += pad;
    const minW = landW * 0.2;
    const minH = landW * 0.14;
    if (x1 - x0 < minW) {
      const c = (x0 + x1) / 2;
      x0 = c - minW / 2;
      x1 = c + minW / 2;
    }
    if (y1 - y0 < minH) {
      const c = (y0 + y1) / 2;
      y0 = c - minH / 2;
      y1 = c + minH / 2;
    }
    const sch = schedule(ob.tracks, T0, T1);
    // The camera follows the front of the outbreak: the average start of the tracks around each
    // place in the order they land (a few either side, so it glides).
    const order = ob.tracks
      .map((_, i) => i)
      .sort((a, b) => sch.at[a] - sch.at[b]);
    const front = order.map((_, r) => {
      let sx = 0;
      let sy = 0;
      let c = 0;
      for (
        let q = Math.max(0, r - 3);
        q <= Math.min(order.length - 1, r + 3);
        q++
      ) {
        sx += ob.tracks[order[q]].a[0];
        sy += ob.tracks[order[q]].a[1];
        c++;
      }
      return [sx / c, sy / c] as [number, number];
    });
    const aspect = Math.min(1.6, Math.max(1.0, (x1 - x0) / (y1 - y0)));
    const vw = Math.min(x1 - x0, Math.max(minW, (x1 - x0) * 0.42));
    return {
      area: [x0, y0, x1, y1] as [number, number, number, number],
      aspect,
      front,
      vw,
      vh: vw / aspect,
      ...sch,
    };
  }, [ob, land]);
  const dots = useMemo(
    () =>
      ob ? ob.tracks.map((t): [number, number] => [t.a[0], t.a[1]]) : null,
    [ob],
  );
  const { ground, flat } = useOutbreakGround(
    ctx.opt.ground !== "off" && ctx.tier !== "low",
    land,
    built?.area ?? null,
    dots,
  );
  useDone((!!built && !!ob && (!!ground || flat)) || failed || noLand);

  useEffect(() => {
    if (!ob || !season) return;
    const when = spanLabel(year, ob.day, ob.last);
    ctx.title({
      kick: sourceKick(season, sup ? sup.name : `Tornado season ${year}`),
      title: sup ? "Super|Outbreak" : "Outbreak|Day",
      sub: `${when}: ${ob.total} tornadoes in ${ob.last > ob.day ? `${ob.last - ob.day + 1} days` : "one day"}`,
    });
    // ctx.title is stable for this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ob, season, year, sup]);

  if (!land || !ob || !built || !season || (!ground && !flat))
    return failed || noLand || (season && !ob) ? (
      <Empty
        title={season ? "A quiet season" : "Tornado history is unavailable"}
        text={
          season
            ? "No tornadoes are on record for it."
            : "The tornado record could not be read just now."
        }
      />
    ) : null;

  const accent = tvc(colors, "tv:vid:edge");
  const panel = tvc(colors, "tv:vid:panel");
  const gold = tvc(colors, "tv:vb:gold");
  const ef = (b: number) => tvc(colors, `tv:vs:ef${Math.min(4, b)}`);
  const strongB = Math.min(4, ob.strongest.lvl);
  const scale = scaleOf(year);
  const LABELS = [0, 1, 2, 3, 4, 5].map((n) => `${scale}${n}`);
  const when = spanLabel(year, ob.day, ob.last);

  const draw = (h: HudCtx) => {
    const { g, u, sec } = h;
    stage(h, accent);
    let { map, side } = splitStage(h, built.aspect);
    // A 4:5 post leaves the side too short for the tally and the toll: the map gives up room.
    const need = 650 * u;
    if (h.portrait && side.h < need) {
      const s = stageBox(h);
      const gap = 36 * u;
      const mh = Math.max(s.h * 0.34, Math.min(map.h, s.h - need - gap));
      const mw = Math.min(s.w, mh * built.aspect);
      map = { x: s.x + (s.w - mw) / 2, y: s.y, w: mw, h: mw / built.aspect };
      side = { x: s.x, y: s.y + map.h + gap, w: s.w, h: s.h - map.h - gap };
    }
    // Real ground earns the whole width, and gives some height back when the toll arrives.
    if (h.portrait && ground) {
      const s = stageBox(h);
      const gap = 34 * u;
      const low = (366 + 284 * into(sec, CARD_AT - 0.7, 0.8)) * u;
      map = { x: s.x, y: s.y, w: s.w, h: Math.max(s.h * 0.3, s.h - low - gap) };
      side = { x: s.x, y: s.y + map.h + gap, w: s.w, h: s.h - map.h - gap };
    }
    // The camera: wide at first, then close on the front of the outbreak as it sweeps east, then
    // back out to the whole day when the toll arrives.
    const n = built.front.length;
    const fi = Math.min(
      n - 1,
      Math.max(0, ((sec - T0 + 0.4) / (T1 - T0 + 0.4)) * (n - 1)),
    );
    const i0 = Math.floor(fi);
    const i1 = Math.min(n - 1, i0 + 1);
    const c: [number, number] = [
      built.front[i0][0] +
        (built.front[i1][0] - built.front[i0][0]) * (fi - i0),
      built.front[i0][1] +
        (built.front[i1][1] - built.front[i0][1]) * (fi - i0),
    ];
    const wide = Math.max(1 - into(sec, 0.2, 1.8), into(sec, T1 + 0.4, 1.6));
    const [ax0, ay0, ax1, ay1] = built.area;
    const cam: [number, number, number, number] = [
      c[0] - built.vw / 2 + (ax0 - (c[0] - built.vw / 2)) * wide,
      c[1] - built.vh / 2 + (ay0 - (c[1] - built.vh / 2)) * wide,
      c[0] + built.vw / 2 + (ax1 - (c[0] + built.vw / 2)) * wide,
      c[1] + built.vh / 2 + (ay1 - (c[1] + built.vh / 2)) * wide,
    ];
    const f = fitFrame(map, cam);
    const intro = into(sec, 0, INTRO + 0.3);
    let px = (x: number, y: number): [number, number] => [
      f.x + x * f.k,
      f.y + y * f.k,
    ];

    // ----- the map
    g.save();
    g.globalAlpha = intro;
    rr(g, map.x, map.y, map.w, map.h, 26 * u);
    const bg = g.createLinearGradient(0, map.y, 0, map.y + map.h);
    bg.addColorStop(0, "rgba(6,10,22,0.97)");
    bg.addColorStop(1, "rgba(2,5,12,0.97)");
    g.fillStyle = bg;
    g.fill();
    g.save();
    g.clip();
    // The land is drawn each frame here (the camera moves, so the cached picture would not do).
    if (ground) px = ground.draw(g, map, cam, sec, g.getTransform().a || 1);
    else {
      g.save();
      g.translate(f.x, f.y);
      g.scale(f.k, f.k);
      g.fillStyle = "rgba(120,150,200,0.09)";
      g.fill(land.path);
      g.lineJoin = "round";
      g.lineWidth = (1.4 * u) / f.k;
      g.strokeStyle = "rgba(190,215,255,0.3)";
      g.stroke(land.path);
      g.restore();
    }

    const counts = [0, 0, 0, 0, 0, 0];
    let landed = 0;
    const pulse = Math.max(0, 1 - Math.abs(sec - (T1 + 1.4)) / 0.8);
    g.lineCap = "round";
    g.lineJoin = "round";
    ob.tracks.forEach((t, i) => {
      const k = span(sec, built.at[i], built.dur[i]);
      if (k <= 0) return;
      landed++;
      counts[Math.min(5, t.lvl)]++;
      const b = Math.min(4, t.lvl);
      const col = ef(b);
      const w = (3.4 + b * 1.5) * u;
      const e = ease(k);
      const calm = 0.8 + pulse * 0.4 + (b >= 3 ? 0.2 : 0);
      // The track's length is shared between its pieces, in order.
      const total = t.polys.reduce((s, p) => s + p.length, 0) || 1;
      let used = 0;
      for (const poly of t.polys) {
        const share = poly.length / total;
        const kk = Math.min(1, Math.max(0, (e - used) / share));
        used += share;
        if (kk <= 0) continue;
        const pts = partOf(poly, kk);
        g.beginPath();
        pts.forEach(([x, y], j) => {
          const [sx, sy] = px(x, y);
          if (j) g.lineTo(sx, sy);
          else g.moveTo(sx, sy);
        });
        g.save();
        g.globalCompositeOperation = "lighter";
        g.globalAlpha = Math.min(1, 0.2 * calm);
        g.strokeStyle = col;
        g.lineWidth = w * 2.2;
        g.stroke();
        g.restore();
        g.save();
        g.globalAlpha = Math.min(1, calm);
        g.strokeStyle = col;
        g.lineWidth = w;
        g.shadowColor = col;
        g.shadowBlur = (b >= 3 ? 14 : 6) * u;
        g.stroke();
        g.restore();
        if (k < 1 && kk < 1) {
          const [hx, hy] = px(...pts[pts.length - 1]);
          g.save();
          g.beginPath();
          g.arc(hx, hy, w * 1.25, 0, Math.PI * 2);
          g.fillStyle = "#fff";
          g.shadowColor = col;
          g.shadowBlur = 16 * u;
          g.fill();
          g.restore();
        }
      }
      if (b >= 3) {
        const [sx, sy] = px(...t.a);
        ping(h, sx, sy, sec - built.at[i], col, { r: 4, ring: 1.1, keep: 0 });
      }
    });

    // Where the strongest one is, named once the card is up.
    const ca = into(sec, CARD_AT, 0.8);
    if (ca > 0) {
      const t = ob.strongest;
      const mid = t.polys[0][Math.floor(t.polys[0].length / 2)];
      const [mx, my] = px(...mid);
      const col = ef(strongB);
      g.save();
      g.globalAlpha = ca;
      g.strokeStyle = col;
      g.lineWidth = 2.4 * u;
      g.beginPath();
      g.arc(mx, my, (16 + 4 * Math.sin(sec * 4)) * u, 0, Math.PI * 2);
      g.stroke();
      g.restore();
    }
    g.restore(); // the map clip

    // The chip: what this is and how many have landed.
    // The chip shrinks with a small map (a 4:5 post) so it does not hide the tracks.
    const cs = Math.max(0.72, Math.min(1, map.w / (600 * u)));
    const chipW = Math.min(map.w * 0.7, 480 * u);
    const cx = map.x + 22 * u * cs;
    const cy = map.y + 22 * u * cs;
    plate(h, cx, cy, chipW, 88 * u * cs, {
      panel,
      edge: alpha(accent, 0.6),
      a: 0.88,
      r: 20 * cs,
    });
    tag(h, `${when}  ·  ${year}`, cx + 22 * u * cs, cy + 34 * u * cs, {
      size: 14 * cs,
      color: accent,
    });
    g.textAlign = "left";
    g.textBaseline = "alphabetic";
    g.font = `800 ${34 * u * cs}px ${h.font.display}`;
    g.fillStyle = h.ink;
    g.fillText(
      `${landed} OF ${ob.total} TORNADOES`,
      cx + 22 * u * cs,
      cy + 72 * u * cs,
      chipW - 44 * u * cs,
    );
    rr(g, map.x, map.y, map.w, map.h, 26 * u);
    g.lineWidth = 2 * u;
    g.strokeStyle = alpha(accent, 0.55);
    g.shadowColor = accent;
    g.shadowBlur = 14 * u;
    g.stroke();
    g.restore(); // the intro fade

    // ----- the side: the date, the tally by strength, then the day's cost
    const sx = side.x;
    const sw = side.w;
    let y = side.y;
    g.save();
    g.globalAlpha = intro;
    tag(
      h,
      sup ? sup.name.toUpperCase() : "TORNADO OUTBREAK DAY",
      sx,
      y + 14 * u,
      {
        size: 13,
        a: 0.7,
      },
    );
    title(h, when, sx, y + (h.portrait ? 92 : 80) * u, {
      size: h.portrait ? 84 : 70,
      glow: accent,
    });
    y += (h.portrait ? 124 : 112) * u;

    // The tally: one column per strength, filling as the tracks land.
    const th = (h.portrait ? 210 : 220) * u;
    plate(h, sx, y, sw, th, {
      panel,
      edge: alpha(accent, 0.55),
      a: 0.92,
      r: 24,
    });
    tag(h, "TORNADOES BY STRENGTH", sx + 26 * u, y + 36 * u, {
      size: 13,
      a: 0.7,
    });
    const cols = ob.byLvl[5] > 0 ? 6 : 5;
    const cw = (sw - 52 * u) / cols;
    const base = y + th - 52 * u;
    const top = y + 62 * u;
    const most = Math.max(1, ...ob.byLvl);
    for (let b = 0; b < cols; b++) {
      const x = sx + 26 * u + cw * b;
      const col = ef(b);
      const hgt = ((counts[b] || 0) / most) * (base - top - 34 * u);
      g.save();
      g.fillStyle = alpha(h.ink, 0.07);
      rr(g, x + cw * 0.18, top + 26 * u, cw * 0.64, base - top - 26 * u, 8 * u);
      g.fill();
      if (hgt > 0) {
        g.shadowColor = col;
        g.shadowBlur = 12 * u;
        g.fillStyle = col;
        rr(g, x + cw * 0.18, base - hgt, cw * 0.64, hgt, 8 * u);
        g.fill();
      }
      g.restore();
      g.textAlign = "center";
      g.font = `800 ${28 * u}px ${h.font.display}`;
      g.fillStyle = counts[b] ? col : alpha(h.ink, 0.35);
      g.fillText(String(counts[b]), x + cw / 2, base - hgt - 10 * u);
      tag(h, LABELS[b], x + cw / 2, y + th - 20 * u, {
        size: 12,
        align: "center",
        a: 0.7,
      });
    }
    y += th + 22 * u;

    // The card: the strongest, the longest and the cost.
    const ka = into(sec, CARD_AT, 0.8);
    if (ka > 0) {
      const ch = Math.max(262 * u, Math.min(side.y + side.h - y, 350 * u));
      g.save();
      g.globalAlpha = intro * ka;
      g.translate(0, (1 - ka) * 26 * u);
      plate(h, sx, y, sw, ch, {
        panel,
        edge: gold,
        a: 0.94,
        glow: true,
        r: 24,
      });
      tag(h, sup ? "THE TOLL" : "THE DAY'S TOLL", sx + 26 * u, y + 38 * u, {
        size: 13,
        color: gold,
      });
      const rows: [string, string][] = [
        [
          `${LABELS[Math.min(5, ob.strongest.lvl)]} in ${ob.strongest.st || "the field"}`,
          "STRONGEST",
        ],
        [`${Math.round(ob.longest.miles)} miles`, "LONGEST TRACK"],
        [`${ob.deaths}`, ob.deaths === 1 ? "LIFE LOST" : "LIVES LOST"],
        [`${ob.hurt}`, "INJURED"],
      ];
      const cols2 = 2;
      const cw2 = (sw - 52 * u) / cols2;
      rows.forEach(([v, l], i) => {
        const a = into(sec, CARD_AT + 0.4 + i * 0.25, 0.6);
        const x = sx + 26 * u + cw2 * (i % cols2);
        const yy = y + 100 * u + Math.floor(i / cols2) * 84 * u;
        g.save();
        g.globalAlpha = a;
        g.textAlign = "left";
        g.font = `800 ${(h.portrait ? 42 : 36) * u}px ${h.font.display}`;
        g.fillStyle = gold;
        g.fillText(v, x, yy, cw2 - 14 * u);
        tag(h, l, x, yy + 26 * u, { size: 12, a: 0.65 });
        g.restore();
      });
      const names = ob.states
        .slice(0, 6)
        .map((s) => s.st)
        .join("  ·  ");
      if (names) {
        g.textAlign = "left";
        tag(h, names, sx + 26 * u, y + ch - 26 * u, { size: 14, a: 0.8 });
      }
      g.restore();
    }
    g.restore();
  };

  return <Hud draw={draw} />;
}
