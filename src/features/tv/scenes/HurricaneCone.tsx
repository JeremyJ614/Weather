"use client";

import { useEffect, useMemo, useRef } from "react";
import { pick } from "@/lib/colors/pick";
import { CONE, tierOf } from "@/lib/tropical/style";
import {
  coneCircles,
  coneRadius,
  miles,
  sampleTrack,
  windMph,
  type Check,
  type ConeBasin,
  type FcPoint,
} from "@/lib/tropical/clip";
import { tvc } from "@/lib/tv/colors";
import { useColors, useFeed, useScene } from "../core";
import { Empty, useDone } from "./PlaceKit";
import {
  Hud,
  alpha,
  ease,
  haloText,
  lift,
  rr,
  stamp,
  type HudCtx,
} from "./video/clip";
import { into, plate, span, stage, stageBox, tag, type Box } from "./video/kit";

/**
 * Hurricane Track and Cone (Jay's Social Corner, upgrade list Z2 14): one storm's National
 * Hurricane Center forecast, drawn the way NHC draws it (the cone is the union of the 2 in 3
 * probability circles along the forecast track), then the storm's real track drawn over it with
 * each forecast point checked against where the center really was. A storm still going shows its
 * newest forecast; a finished one shows the forecast made a few days before its peak.
 */
export const HURRICANE_CONE_CLIP = 18;

type Fix = { dtg: string; lat: number; lon: number; kt: number; type: string };
type Clip = {
  id: string;
  name: string;
  year: number;
  live: boolean;
  cycle: string;
  cone: ConeBasin;
  forecast: FcPoint[];
  past: [number, number, number][];
  actual: Fix[];
  checks: Check[];
  peak: { kt: number; mb: number | null; dtg: string };
  now: [number, number, number] | null;
};
type Land = { rings: number[][] };

const dtgMs = (d: string) =>
  Date.UTC(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6, 8), +d.slice(8, 10));
const RAD = Math.PI / 180;
const lonOf = (lon: number) => (lon > 40 ? lon - 360 : lon);
const mercY = (lat: number) =>
  Math.log(
    Math.tan(Math.PI / 4 + (Math.min(84, Math.max(-84, lat)) * RAD) / 2),
  );
const TS_KT = 34;
const HU_KT = 64;
const classWord = (kt: number) =>
  kt >= HU_KT
    ? "Hurricane"
    : kt >= TS_KT
      ? "Tropical Storm"
      : "Tropical Depression";

type Rect = { x: number; y: number; w: number; h: number };
const hit = (a: Rect, b: Rect) =>
  a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

/** Phase times of the 18 second clip. */
const PAST_AT = 0.7;
const PAST_LEN = 2.3;
const CONE_AT = 3.2;
const CONE_LEN = 5.2;
const ACT_AT = 9.6;
const ACT_LEN = 4.6;
const VERDICT_AT = 14.4;

function layout(h: HudCtx, aspect: number): { map: Box; card: Box } {
  const s = stageBox(h);
  const gap = 30 * h.u;
  if (h.portrait) {
    // A tall picture gives the map only the height the track needs, and the rest to the card.
    const mh = Math.min(s.h * 0.58, Math.max(s.h * 0.5, s.w / aspect));
    return {
      map: { x: s.x, y: s.y, w: s.w, h: mh },
      card: { x: s.x, y: s.y + mh + gap, w: s.w, h: s.h - mh - gap },
    };
  }
  const mw = s.w * 0.62;
  return {
    map: { x: s.x, y: s.y, w: mw, h: s.h },
    card: { x: s.x + mw + 40 * h.u, y: s.y, w: s.w - mw - 40 * h.u, h: s.h },
  };
}

export default function HurricaneCone() {
  const ctx = useScene();
  const colors = useColors();
  const asked = String(ctx.opt.storm ?? "auto")
    .trim()
    .toLowerCase();
  const storm = /^(al|ep|cp)\d{6}$/.test(asked) ? asked : "auto";
  const cyc = /^\d{10}$/.test(String(ctx.opt.cycle ?? "").trim())
    ? `&cycle=${String(ctx.opt.cycle).trim()}`
    : "";
  const clip = useFeed<Clip>(
    `/api/tropical/clip?storm=${storm}${cyc}`,
    1_800_000,
  );
  const land = useFeed<Land>("/maps/basin-land.json", 86_400_000);
  const d = clip.data;
  useDone((!!d && !!land.data) || clip.failed || land.failed);

  const baseRef = useRef<{ key: string; cv: HTMLCanvasElement } | null>(null);
  const coneRef = useRef<HTMLCanvasElement | null>(null);

  const tz = d?.cone === "pac" ? "America/Los_Angeles" : "America/New_York";
  // The land as one path in Mercator units (longitude in radians, minus the stretched latitude).
  const path = useMemo(() => {
    if (!land.data) return null;
    const p = new Path2D();
    for (const ring of land.data.rings) {
      for (let i = 0; i + 1 < ring.length; i += 2) {
        const x = ring[i] * RAD;
        const y = -mercY(ring[i + 1]);
        if (i === 0) p.moveTo(x, y);
        else p.lineTo(x, y);
      }
      p.closePath();
    }
    return p;
  }, [land.data]);

  // Everything that needs the numbers in one place: the forecast hours, the real track by hour,
  // the verdict and the picture's bounds.
  const m = useMemo(() => {
    if (!d || !d.forecast.length) return null;
    const fc = d.forecast;
    const cycleMs = dtgMs(d.cycle);
    const lastTau = fc[fc.length - 1].tau;
    const act = d.actual
      .map((a) => ({ ...a, hrs: (dtgMs(a.dtg) - cycleMs) / 3_600_000 }))
      .filter((a) => a.hrs > 0 && a.hrs <= lastTau + 0.1);
    const start = fc[0];
    const real: { lat: number; lon: number; kt: number; hrs: number }[] =
      act.length
        ? [{ lat: start.lat, lon: start.lon, kt: start.kt, hrs: 0 }, ...act]
        : [];
    const circles = coneCircles(fc, d.cone, 6);
    const pts: [number, number][] = [];
    for (const c of circles) {
      const dl = c.nm / 60;
      pts.push([c.lat + dl, lonOf(c.lon) - dl / Math.cos(c.lat * RAD)]);
      pts.push([c.lat - dl, lonOf(c.lon) + dl / Math.cos(c.lat * RAD)]);
    }
    for (const q of d.past) pts.push([q[0], lonOf(q[1])]);
    for (const q of real) pts.push([q.lat, lonOf(q.lon)]);
    let la0 = Infinity;
    let la1 = -Infinity;
    let lo0 = Infinity;
    let lo1 = -Infinity;
    for (const [la, lo] of pts) {
      la0 = Math.min(la0, la);
      la1 = Math.max(la1, la);
      lo0 = Math.min(lo0, lo);
      lo1 = Math.max(lo1, lo);
    }
    // Never closer than a stretch of ocean, and some air around the edges.
    const grow = (a: number, b: number, min: number): [number, number] => {
      const mid = (a + b) / 2;
      const half = Math.max((b - a) / 2, min / 2) * 1.16;
      return [mid - half, mid + half];
    };
    [lo0, lo1] = grow(lo0, lo1, 18);
    [la0, la1] = grow(la0, la1, 10);
    const bounds = {
      x0: lo0 * RAD,
      x1: lo1 * RAD,
      y0: mercY(la0),
      y1: mercY(la1),
      lat0: la0,
      lat1: la1,
      lon0: lo0,
      lon1: lo1,
    };
    const checked = d.checks.filter((c) => c.inside !== null);
    const inside = checked.filter((c) => c.inside).length;
    const miss = checked.length
      ? Math.round(
          miles(
            checked.reduce((s, c) => s + (c.errNm ?? 0), 0) / checked.length,
          ),
        )
      : 0;
    const fcPeak = fc.reduce((b, p) => (p.kt > b.kt ? p : b), fc[0]);
    const actPeak = real.length
      ? real.reduce((b, p) => (p.kt > b.kt ? p : b), real[0])
      : null;
    return {
      fc,
      lastTau,
      cycleMs,
      real,
      bounds,
      checked: checked.length,
      inside,
      miss,
      fcPeak,
      actPeak,
      realEnd: real.length ? real[real.length - 1].hrs : 0,
    };
  }, [d]);

  useEffect(() => {
    if (!d) return;
    ctx.title({
      kick: "National Hurricane Center",
      title: "Track|and Cone",
      sub: `${classWord(d.now?.[2] ?? 0)} ${d.name}${d.live ? "" : ` · ${d.year}`}`,
    });
    // ctx.title is stable for this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [d]);

  if (!d || !m || !path)
    return clip.failed || land.failed ? (
      <Empty
        title="No hurricane forecast to show"
        text="The National Hurricane Center's forecast archive isn't answering right now. Try again in a few minutes."
      />
    ) : null;

  const panel = tvc(colors, "tv:vid:panel");
  const cone = pick(colors, "trop:cone", CONE);
  const good = tvc(colors, "tv:hc:in");
  const bad = tvc(colors, "tv:hc:out");
  const tierColor = (kt: number) => {
    const t = tierOf(kt);
    return pick(colors, `trop:${t.key}`, t.color);
  };
  const top = tierColor(m.fcPeak.kt);
  const hasReal = m.real.length > 1;
  const verdictAt = hasReal ? VERDICT_AT : ACT_AT - 0.6;
  const nowKt = d.now?.[2] ?? m.fc[0].kt;

  const draw = (h: HudCtx) => {
    const { g, u, sec } = h;
    const L = layout(
      h,
      (m.bounds.x1 - m.bounds.x0) / (m.bounds.y1 - m.bounds.y0),
    );
    const B = L.map;
    const intro = into(sec, 0, 0.7);
    const ink = h.ink;
    stage(h, top, "#050b14");

    // ---------- Mercator frame that fits the whole story in the map box
    const bd = m.bounds;
    const dx = bd.x1 - bd.x0;
    const dy = bd.y1 - bd.y0;
    const k = Math.min(B.w / dx, B.h / dy);
    const ox = B.x + (B.w - dx * k) / 2 - bd.x0 * k;
    const oy = B.y + (B.h - dy * k) / 2 + bd.y1 * k;
    const X = (lon: number) => ox + lonOf(lon) * RAD * k;
    const Y = (lat: number) => oy - mercY(lat) * k;
    const pxOf = (nm: number, lat: number) =>
      ((nm / 60) * RAD * k) / Math.cos(lat * RAD);
    const dpr = g.getTransform().a || 1;

    // ---------- Base: sea, graticule and land, drawn once per size
    const key = `${h.w}x${h.h}|${dpr}|${B.x.toFixed(0)},${B.y.toFixed(0)}|${k.toFixed(3)}|${ox.toFixed(0)}|${oy.toFixed(0)}`;
    if (!baseRef.current || baseRef.current.key !== key) {
      const cv = document.createElement("canvas");
      cv.width = Math.round(B.w * dpr);
      cv.height = Math.round(B.h * dpr);
      const q = cv.getContext("2d");
      if (q) {
        q.setTransform(dpr, 0, 0, dpr, -B.x * dpr, -B.y * dpr);
        const sea = q.createLinearGradient(0, B.y, 0, B.y + B.h);
        sea.addColorStop(0, "#0a2038");
        sea.addColorStop(1, "#05121f");
        q.fillStyle = sea;
        q.fillRect(B.x, B.y, B.w, B.h);
        const lonSpan = bd.lon1 - bd.lon0;
        const step = lonSpan > 45 ? 10 : lonSpan > 20 ? 5 : 2;
        q.lineWidth = 1 * u;
        q.strokeStyle = "rgba(160,200,255,0.07)";
        q.fillStyle = "rgba(190,215,255,0.42)";
        q.font = `700 ${11 * u}px ${h.font.mono}`;
        q.letterSpacing = `${1.4 * u}px`;
        for (
          let lo = Math.ceil(bd.lon0 / step) * step;
          lo <= bd.lon1;
          lo += step
        ) {
          const x = X(lo);
          q.beginPath();
          q.moveTo(x, B.y);
          q.lineTo(x, B.y + B.h);
          q.stroke();
          q.textAlign = "center";
          q.fillText(
            `${Math.abs(lo)}°${lo < 0 ? "W" : "E"}`,
            x,
            B.y + B.h - 10 * u,
          );
        }
        for (
          let la = Math.ceil(bd.lat0 / step) * step;
          la <= bd.lat1;
          la += step
        ) {
          const y = Y(la);
          q.beginPath();
          q.moveTo(B.x, y);
          q.lineTo(B.x + B.w, y);
          q.stroke();
          q.textAlign = "left";
          q.fillText(
            `${Math.abs(la)}°${la < 0 ? "S" : "N"}`,
            B.x + 10 * u,
            y - 6 * u,
          );
        }
        q.save();
        q.translate(ox, oy);
        q.scale(k, k);
        q.fillStyle = "rgba(120,150,200,0.10)";
        q.fill(path);
        q.lineJoin = "round";
        q.lineWidth = (1.3 * u) / k;
        q.strokeStyle = "rgba(190,215,255,0.34)";
        q.stroke(path);
        q.restore();
      }
      baseRef.current = { key, cv };
    }

    // ---------- The map panel
    g.save();
    g.globalAlpha = intro;
    g.save();
    rr(g, B.x, B.y, B.w, B.h, 26 * u);
    g.clip();
    g.drawImage(baseRef.current.cv, B.x, B.y, B.w, B.h);

    const pt = (lat: number, lon: number): [number, number] => [X(lon), Y(lat)];

    // The storm's past, drawn first, colored by how strong it was at each fix.
    const pastP = span(sec, PAST_AT, PAST_LEN);
    const drawTrail = (
      list: { lat: number; lon: number; kt: number }[],
      frac: number,
      w: number,
      a: number,
    ): [number, number] | null => {
      if (list.length < 2 || frac <= 0)
        return list.length ? pt(list[0].lat, list[0].lon) : null;
      const reach = frac * (list.length - 1);
      const whole = Math.floor(reach);
      g.save();
      g.lineCap = "round";
      g.lineJoin = "round";
      g.lineWidth = w;
      g.globalAlpha *= a;
      let head = pt(list[0].lat, list[0].lon);
      for (let i = 0; i < list.length - 1 && i <= whole; i++) {
        const p0 = pt(list[i].lat, list[i].lon);
        const p1full = pt(list[i + 1].lat, list[i + 1].lon);
        const f = i === whole ? reach - whole : 1;
        const p1: [number, number] = [
          p0[0] + (p1full[0] - p0[0]) * f,
          p0[1] + (p1full[1] - p0[1]) * f,
        ];
        const c = tierColor(list[i + (f > 0.5 ? 1 : 0)].kt);
        g.strokeStyle = c;
        g.shadowColor = c;
        g.shadowBlur = 9 * u;
        g.beginPath();
        g.moveTo(p0[0], p0[1]);
        g.lineTo(p1[0], p1[1]);
        g.stroke();
        head = p1;
      }
      g.restore();
      return head;
    };
    const pastList = d.past.map((q) => ({ lat: q[0], lon: q[1], kt: q[2] }));
    drawTrail(pastList, ease(pastP), 4.4 * u, 0.95);

    // The cone, built from the circles NHC draws, up to the hour the reveal has reached.
    const coneP = ease(span(sec, CONE_AT, CONE_LEN));
    const maxTau = m.lastTau * coneP;
    if (maxTau > 0.5) {
      const circles = coneCircles(m.fc, d.cone, 1.5).filter(
        (c) => c.tau <= maxTau,
      );
      const front = sampleTrack(m.fc, maxTau);
      circles.push({
        tau: front.tau,
        lat: front.lat,
        lon: front.lon,
        nm: coneRadius(front.tau, d.cone),
      });
      let cv = coneRef.current;
      const cw = Math.round(B.w * dpr);
      const ch = Math.round(B.h * dpr);
      if (!cv) {
        cv = document.createElement("canvas");
        coneRef.current = cv;
      }
      if (cv.width !== cw || cv.height !== ch) {
        cv.width = cw;
        cv.height = ch;
      }
      const q = cv.getContext("2d");
      if (q) {
        q.setTransform(1, 0, 0, 1, 0, 0);
        q.clearRect(0, 0, cv.width, cv.height);
        q.setTransform(dpr, 0, 0, dpr, -B.x * dpr, -B.y * dpr);
        const ring = () => {
          q.beginPath();
          for (const c of circles) {
            const r = pxOf(c.nm, c.lat);
            if (r < 0.4) continue;
            const x = X(c.lon);
            const y = Y(c.lat);
            q.moveTo(x + r, y);
            q.arc(x, y, r, 0, Math.PI * 2);
          }
        };
        // The rim: every circle's outline, then the inside cleared so only the outer edge is left.
        q.save();
        ring();
        q.lineWidth = 5 * u;
        q.strokeStyle = alpha(lift(cone, 0.6), 0.95);
        q.shadowColor = cone;
        q.shadowBlur = 16 * u;
        q.stroke();
        q.restore();
        q.save();
        q.globalCompositeOperation = "destination-out";
        ring();
        q.fillStyle = "#000";
        q.fill();
        q.restore();
        q.save();
        ring();
        q.fillStyle = alpha(cone, 0.24);
        q.fill();
        q.restore();
      }
      g.drawImage(cv, B.x, B.y, B.w, B.h);

      // The forecast line down the middle of the cone.
      g.save();
      g.setLineDash([10 * u, 8 * u]);
      g.lineWidth = 2.2 * u;
      g.strokeStyle = alpha("#ffffff", 0.78);
      g.beginPath();
      for (let t = 0; t <= maxTau + 0.01; t += 2) {
        const s = sampleTrack(m.fc, Math.min(t, maxTau));
        const [x, y] = pt(s.lat, s.lon);
        if (t === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.stroke();
      g.restore();
    }

    // The forecast points, each popping when the cone reaches it, with a label that stays clear
    // of the others.
    const fdots = m.fc.filter((p) => p.tau > 0);
    const placed: Rect[] = [];
    const sw = (h.portrait ? 116 : 134) * u;
    const sh = (h.portrait ? 46 : 52) * u;
    for (const p of m.fc) {
      const [x, y] = pt(p.lat, p.lon);
      placed.push({ x: x - 14 * u, y: y - 14 * u, w: 28 * u, h: 28 * u });
    }
    for (const q of d.past.slice(-1)) {
      const [x, y] = pt(q[0], q[1]);
      placed.push({ x: x - 26 * u, y: y - 26 * u, w: 52 * u, h: 52 * u });
    }
    const labels = new Map<number, Rect & { al: CanvasTextAlign }>();
    const inset: Rect = {
      x: B.x + 10 * u,
      y: B.y + 56 * u,
      w: B.w - 20 * u,
      h: B.h - 90 * u,
    };
    for (const p of fdots) {
      const [x, y] = pt(p.lat, p.lon);
      const gap = 16 * u;
      const cand: (Rect & { al: CanvasTextAlign })[] = [
        { x: x + gap, y: y - sh / 2, w: sw, h: sh, al: "left" },
        { x: x - gap - sw, y: y - sh / 2, w: sw, h: sh, al: "right" },
        { x: x - sw / 2, y: y - gap - sh, w: sw, h: sh, al: "center" },
        { x: x - sw / 2, y: y + gap, w: sw, h: sh, al: "center" },
      ];
      for (const c of cand) {
        const inside =
          c.x >= inset.x &&
          c.y >= inset.y &&
          c.x + c.w <= inset.x + inset.w &&
          c.y + c.h <= inset.y + inset.h;
        if (inside && !placed.some((o) => hit(c, o))) {
          placed.push(c);
          labels.set(p.tau, c);
          break;
        }
      }
    }
    for (const p of fdots) {
      const pop = into(
        sec,
        CONE_AT + (p.tau / m.lastTau) * CONE_LEN * 0.72,
        0.5,
      );
      if (pop <= 0 || maxTau < p.tau * 0.6) continue;
      const [x, y] = pt(p.lat, p.lon);
      const col = tierColor(p.kt);
      g.save();
      g.globalAlpha = pop;
      g.shadowColor = col;
      g.shadowBlur = 14 * u;
      g.beginPath();
      g.arc(x, y, 9 * u * (0.6 + 0.4 * pop), 0, Math.PI * 2);
      g.fillStyle = col;
      g.fill();
      g.shadowBlur = 0;
      g.lineWidth = 2.6 * u;
      g.strokeStyle = "#ffffff";
      g.stroke();
      const lab = labels.get(p.tau);
      g.globalAlpha = pop * (1 - (hasReal ? 0.7 : 0) * into(sec, ACT_AT, 1.2));
      if (lab) {
        const st = stamp(m.cycleMs + p.tau * 3_600_000, tz);
        const ax =
          lab.al === "left"
            ? lab.x
            : lab.al === "right"
              ? lab.x + lab.w
              : lab.x + lab.w / 2;
        haloText(h, `${st.day} ${st.time}`.toUpperCase(), ax, lab.y + 16 * u, {
          size: h.portrait ? 11 : 12,
          color: alpha("#ffffff", 0.82),
          align: lab.al,
          weight: 700,
          family: h.font.mono,
        });
        haloText(h, `${windMph(p.kt)} MPH`, ax, lab.y + sh - 6 * u, {
          size: h.portrait ? 21 : 24,
          color: lift(col, 0.62),
          align: lab.al,
        });
      }
      g.restore();
    }

    // What really happened: the storm's own track, with each forecast point checked against it.
    const actP = span(sec, ACT_AT, ACT_LEN);
    const hrsA = m.realEnd * ease(actP);
    if (hasReal && actP > 0) {
      const frac = Math.min(1, hrsA / m.realEnd);
      // The track is drawn by fix, so find the fraction of the list that reaches `hrsA`.
      const idx = Math.max(
        0,
        m.real.findIndex((r) => r.hrs >= hrsA),
      );
      const upto = idx === 0 && hrsA >= m.realEnd ? m.real.length - 1 : idx;
      const prev = m.real[Math.max(0, upto - 1)];
      const nxt = m.real[upto];
      const within =
        nxt.hrs > prev.hrs
          ? Math.min(1, (hrsA - prev.hrs) / (nxt.hrs - prev.hrs))
          : 1;
      const listFrac =
        frac >= 1 ? 1 : (Math.max(0, upto - 1) + within) / (m.real.length - 1);
      const head = drawTrail(m.real, listFrac, 5.6 * u, 1);
      for (const c of d.checks) {
        if (!c.actual || hrsA < c.tau) continue;
        const f = m.fc.find((p) => p.tau === c.tau);
        if (!f) continue;
        const a = ease(Math.min(1, Math.max(0, (hrsA - c.tau) / 8)));
        const [fx, fy] = pt(f.lat, f.lon);
        const [ax, ay] = pt(c.actual.lat, c.actual.lon);
        const col = c.inside ? good : bad;
        g.save();
        g.globalAlpha = a;
        g.lineWidth = 3 * u;
        g.strokeStyle = col;
        g.shadowColor = col;
        g.shadowBlur = 10 * u;
        g.beginPath();
        g.moveTo(fx, fy);
        g.lineTo(fx + (ax - fx) * a, fy + (ay - fy) * a);
        g.stroke();
        g.beginPath();
        g.arc(ax, ay, 8 * u, 0, Math.PI * 2);
        g.fillStyle = "#04080f";
        g.fill();
        g.lineWidth = 3.4 * u;
        g.strokeStyle = col;
        g.stroke();
        g.restore();
      }
      if (head && actP < 1)
        swirl(h, head[0], head[1], 18 * u, tierColor(m.real[upto].kt), sec);
    }

    // A forecast with no real track yet: a storm marker rides the forecast line, growing and
    // changing color with the forecast wind, and reads out the hour it is at.
    const trav = span(sec, ACT_AT, ACT_LEN);
    if (!hasReal && trav > 0 && trav < 1) {
      const s = sampleTrack(m.fc, m.lastTau * ease(trav));
      const [x, y] = pt(s.lat, s.lon);
      const c = tierColor(s.kt);
      swirl(h, x, y, (15 + s.kt / 9) * u, c, sec);
      const st = stamp(m.cycleMs + s.tau * 3_600_000, tz);
      const right = x < B.x + B.w * 0.6;
      haloText(
        h,
        `${st.day} ${st.time}`.toUpperCase(),
        x + (right ? 1 : -1) * 34 * u,
        y - 10 * u,
        {
          size: 12,
          color: alpha("#ffffff", 0.9),
          align: right ? "left" : "right",
          weight: 700,
          family: h.font.mono,
        },
      );
      haloText(
        h,
        `${windMph(s.kt)} MPH`,
        x + (right ? 1 : -1) * 34 * u,
        y + 16 * u,
        {
          size: h.portrait ? 24 : 28,
          color: lift(c, 0.65),
          align: right ? "left" : "right",
        },
      );
    }

    // The storm where the forecast starts: a spinning marker, and a ring ping on arrival.
    {
      const [x, y] = pt(m.fc[0].lat, m.fc[0].lon);
      const a = into(sec, PAST_AT + PAST_LEN * 0.8, 0.5);
      if (
        a > 0 &&
        !(hasReal && actP > 0 && actP < 1) &&
        !(!hasReal && trav > 0 && trav < 1)
      ) {
        g.save();
        g.globalAlpha = a;
        swirl(h, x, y, 21 * u, tierColor(nowKt), sec);
        g.restore();
      }
    }
    g.restore(); // clip

    // Map chrome: what the picture is, and a key.
    g.save();
    tag(h, "NHC FORECAST", B.x + 22 * u, B.y + 38 * u, { size: 14, a: 0.8 });
    const st0 = stamp(m.cycleMs, tz);
    tag(
      h,
      `ISSUED ${st0.day} ${st0.time} ${st0.zone}`.toUpperCase(),
      B.x + B.w - 22 * u,
      B.y + 38 * u,
      {
        size: 13,
        align: "right",
        a: 0.6,
      },
    );
    g.restore();
    rr(g, B.x, B.y, B.w, B.h, 26 * u);
    g.lineWidth = 2.2 * u;
    g.strokeStyle = alpha(top, 0.7);
    g.shadowColor = top;
    g.shadowBlur = 18 * u;
    g.stroke();
    g.restore();

    // ---------- The card
    const C = L.card;
    const a0 = into(sec, 0.5, 0.7);
    g.save();
    g.globalAlpha = a0;
    g.translate(0, (1 - a0) * 14 * u);
    const nm0 = classWord(nowKt).toUpperCase();
    tag(
      h,
      `${nm0} · ${windMph(nowKt)} MPH WHEN THIS FORECAST WAS MADE`.toUpperCase(),
      C.x,
      C.y + 14 * u,
      {
        size: h.portrait ? 12 : 13,
        a: 0.7,
      },
    );
    g.textAlign = "left";
    g.textBaseline = "alphabetic";
    g.font = `800 ${(h.portrait ? 64 : 72) * u}px ${h.font.display}`;
    g.fillStyle = ink;
    g.shadowColor = top;
    g.shadowBlur = 20 * u;
    g.fillText(
      d.name.toUpperCase(),
      C.x,
      C.y + (h.portrait ? 80 : 90) * u,
      C.w,
    );
    g.restore();

    const vh = (h.portrait ? 150 : 200) * u;
    const headH = (h.portrait ? 108 : 124) * u;
    const rowsY = C.y + headH;
    const rowsH = C.h - headH - vh - 18 * u;
    const cols = h.portrait ? 2 : 1;
    const nRows = d.checks.length;
    const perCol = Math.ceil(nRows / cols);
    const rowH = Math.min((h.portrait ? 50 : 50) * u, rowsH / perCol);
    const colW = (C.w - (cols - 1) * 24 * u) / cols;
    d.checks.forEach((c, i) => {
      const f = m.fc.find((p) => p.tau === c.tau);
      if (!f) return;
      const col = Math.floor(i / perCol);
      const row = i % perCol;
      const rx = C.x + col * (colW + 24 * u);
      const ry = rowsY + row * rowH;
      const ra = into(
        sec,
        CONE_AT + (c.tau / m.lastTau) * CONE_LEN * 0.72 + 0.1,
        0.5,
      );
      if (ra <= 0) return;
      const tc = tierColor(f.kt);
      const st = stamp(m.cycleMs + c.tau * 3_600_000, tz);
      g.save();
      g.globalAlpha = ra;
      g.translate((1 - ra) * 14 * u, 0);
      g.fillStyle = alpha("#ffffff", 0.05);
      rr(g, rx, ry + 3 * u, colW, rowH - 6 * u, 10 * u);
      g.fill();
      g.fillStyle = tc;
      g.fillRect(rx, ry + 8 * u, 4 * u, rowH - 16 * u);
      const mid = ry + rowH / 2;
      tag(h, `${st.day} ${st.time}`.toUpperCase(), rx + 16 * u, mid + 5 * u, {
        size: h.portrait ? 12 : 13,
        a: 0.78,
      });
      g.textAlign = "left";
      g.textBaseline = "alphabetic";
      g.font = `800 ${(h.portrait ? 22 : 26) * u}px ${h.font.display}`;
      g.fillStyle = lift(tc, 0.62);
      g.fillText(
        `${windMph(f.kt)} MPH`,
        rx + (h.portrait ? 112 : 140) * u,
        mid + 8 * u,
      );
      // The result column once the real track has reached this hour.
      const done = hasReal && (hrsA >= c.tau || actP >= 1);
      const rt = done
        ? actP >= 1
          ? 1
          : ease(Math.min(1, Math.max(0, (hrsA - c.tau) / 8)))
        : 0;
      g.globalAlpha = ra * rt;
      if (c.actual && c.errNm != null) {
        g.textAlign = "right";
        g.font = `700 ${(h.portrait ? 14 : 15) * u}px ${h.font.mono}`;
        g.letterSpacing = `${1.4 * u}px`;
        g.fillStyle = c.inside ? good : bad;
        g.fillText(
          `${c.inside ? "INSIDE" : "OUTSIDE"} · ${miles(c.errNm).toLocaleString("en-US")} MI`,
          rx + colW - 14 * u,
          mid + 5 * u,
        );
        g.letterSpacing = "0px";
      } else if (done) {
        tag(h, "STORM ENDED", rx + colW - 14 * u, mid + 5 * u, {
          size: 12,
          align: "right",
          a: 0.55,
        });
      }
      g.restore();
    });

    // The verdict.
    {
      const a = into(sec, verdictAt, 0.8);
      const vy = C.y + C.h - vh;
      g.save();
      g.globalAlpha = a;
      g.translate(0, (1 - a) * 18 * u);
      const edge = hasReal ? (m.inside * 3 >= m.checked * 2 ? good : bad) : top;
      plate(h, C.x, vy, C.w, vh, { panel, edge, a: 0.92, glow: true });
      if (hasReal && m.checked) {
        const n = Math.round(m.inside * into(sec, verdictAt + 0.2, 1.2));
        g.textAlign = "left";
        g.textBaseline = "alphabetic";
        g.font = `800 ${(h.portrait ? 64 : 82) * u}px ${h.font.display}`;
        g.fillStyle = ink;
        const big = `${n} OF ${m.checked}`;
        g.fillText(big, C.x + 26 * u, vy + (h.portrait ? 74 : 98) * u);
        tag(
          h,
          "FORECAST POINTS LANDED INSIDE THE CONE",
          C.x + 26 * u,
          vy + (h.portrait ? 102 : 130) * u,
          {
            size: h.portrait ? 11 : 12,
            a: 0.75,
          },
        );
        g.textAlign = "right";
        g.font = `800 ${(h.portrait ? 40 : 50) * u}px ${h.font.display}`;
        g.fillStyle = ink;
        g.fillText(
          `${m.miss} MI`,
          C.x + C.w - 26 * u,
          vy + (h.portrait ? 62 : 80) * u,
        );
        tag(
          h,
          "AVERAGE MISS",
          C.x + C.w - 26 * u,
          vy + (h.portrait ? 88 : 108) * u,
          {
            size: 12,
            align: "right",
            a: 0.7,
          },
        );
        const peakTxt = m.actPeak
          ? `PEAK WIND  FORECAST ${windMph(m.fcPeak.kt)}  ·  REAL ${windMph(m.actPeak.kt)} MPH`
          : `PEAK WIND FORECAST ${windMph(m.fcPeak.kt)} MPH`;
        tag(h, peakTxt, C.x + 26 * u, vy + vh - 22 * u, {
          size: h.portrait ? 12 : 13,
          color: lift(top, 0.6),
        });
      } else {
        const t = tierOf(m.fcPeak.kt);
        g.textAlign = "left";
        g.textBaseline = "alphabetic";
        g.font = `800 ${(h.portrait ? 64 : 82) * u}px ${h.font.display}`;
        g.fillStyle = ink;
        g.fillText(
          `${windMph(m.fcPeak.kt)} MPH`,
          C.x + 26 * u,
          vy + (h.portrait ? 74 : 98) * u,
        );
        tag(
          h,
          `FORECAST PEAK · ${t.label.toUpperCase()}`,
          C.x + 26 * u,
          vy + (h.portrait ? 102 : 130) * u,
          { size: h.portrait ? 11 : 12, color: lift(top, 0.6) },
        );
        const fst = stamp(m.cycleMs + m.fcPeak.tau * 3_600_000, tz);
        tag(
          h,
          `${fst.day} ${fst.time} ${fst.zone}`.toUpperCase(),
          C.x + 26 * u,
          vy + vh - 22 * u,
          {
            size: 12,
            a: 0.7,
          },
        );
        tag(
          h,
          "THE CENTER STAYS IN THE CONE 2 TIMES IN 3",
          C.x + C.w - 26 * u,
          vy + vh - 22 * u,
          {
            size: 11,
            align: "right",
            a: 0.6,
          },
        );
      }
      g.restore();
    }
  };

  return <Hud draw={draw} />;
}

/** A small spinning storm marker: two spiral arms around a bright eye. */
function swirl(
  h: HudCtx,
  x: number,
  y: number,
  r: number,
  color: string,
  sec: number,
) {
  const { g, u } = h;
  g.save();
  g.translate(x, y);
  const halo = g.createRadialGradient(0, 0, 0, 0, 0, r * 1.9);
  halo.addColorStop(0, alpha(color, 0.5));
  halo.addColorStop(1, alpha(color, 0));
  g.fillStyle = halo;
  g.beginPath();
  g.arc(0, 0, r * 1.9, 0, Math.PI * 2);
  g.fill();
  g.rotate(-sec * 2.4);
  g.lineCap = "round";
  g.lineWidth = 3 * u;
  g.strokeStyle = lift(color, 0.62);
  g.shadowColor = color;
  g.shadowBlur = 10 * u;
  for (const base of [0, Math.PI]) {
    g.beginPath();
    for (let a = 0.5; a <= 4.4; a += 0.2) {
      const rad = (r * a) / 4.4;
      const th = base + a * 0.95;
      const px = rad * Math.cos(th);
      const py = rad * Math.sin(th);
      if (a === 0.5) g.moveTo(px, py);
      else g.lineTo(px, py);
    }
    g.stroke();
  }
  g.shadowBlur = 0;
  g.fillStyle = "#ffffff";
  g.beginPath();
  g.arc(0, 0, r * 0.2, 0, Math.PI * 2);
  g.fill();
  g.restore();
}
