"use client";

import { useMemo } from "react";
import { projectIn } from "@/lib/map/usAlbers";
import { useFeed } from "../../core";
import type { AreaData } from "./area";
import { alpha, ease, rr, type HudCtx } from "./clip";

/**
 * What the Social Corner videos built on a drawn map and a stage share (upgrade list Z2): the
 * lower 48 as one Albers path, the dark stage with its slow glow, the box the picture lives in
 * (under the TV's title, above the safe edge) and the small pieces every clip repeats (a stat
 * plate, a count that ticks up, a fade). Everything draws on the one canvas of `Hud`, so a clip
 * plays the same on a phone and on the render server.
 */

export type Box = { x: number; y: number; w: number; h: number };
export type Frame = { x: number; y: number; k: number };

/* ---------- The land */

export type Land = {
  /** Every state outline, in the Albers picture's own units, as one path. */
  path: Path2D;
  /** Left, top, right and bottom of the lower 48 in those units. */
  box: [number, number, number, number];
  /** Each state's middle (of its largest piece), in the same units, with its abbreviation. */
  states: { id: string; x: number; y: number }[];
  /** Each state's own outline and box (left, top, right, bottom), in the same units. */
  shapes: Map<string, { path: Path2D; box: [number, number, number, number] }>;
  /** The same outlines as points, for a picture that bends or tilts the country itself. */
  rings: { id: string; pts: { x: number; y: number }[] }[];
};

type Ring = number[][];
export type Geo = { type: string; coordinates: unknown };

export function ringsOf(geo: Geo): Ring[] {
  if (geo.type === "Polygon") return geo.coordinates as Ring[];
  if (geo.type === "MultiPolygon") return (geo.coordinates as Ring[][]).flat();
  return [];
}

function buildLand(d: AreaData): Land {
  const path = new Path2D();
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  const states: Land["states"] = [];
  const shapes: Land["shapes"] = new Map();
  const rings: Land["rings"] = [];
  for (const f of d.states.features) {
    let big: { x: number; y: number }[] = [];
    const own = new Path2D();
    const ob: [number, number, number, number] = [
      Infinity,
      Infinity,
      -Infinity,
      -Infinity,
    ];
    for (const ring of ringsOf(f.geometry as Geo)) {
      const pts: { x: number; y: number }[] = [];
      ring.forEach(([lon, lat], i) => {
        // The lower 48's own lobe for every point: Alaska and Hawaii are not drawn here.
        const p = projectIn(0, lon, lat);
        pts.push(p);
        if (i === 0) {
          path.moveTo(p.x, p.y);
          own.moveTo(p.x, p.y);
        } else {
          path.lineTo(p.x, p.y);
          own.lineTo(p.x, p.y);
        }
        ob[0] = Math.min(ob[0], p.x);
        ob[1] = Math.min(ob[1], p.y);
        ob[2] = Math.max(ob[2], p.x);
        ob[3] = Math.max(ob[3], p.y);
        x0 = Math.min(x0, p.x);
        y0 = Math.min(y0, p.y);
        x1 = Math.max(x1, p.x);
        y1 = Math.max(y1, p.y);
      });
      path.closePath();
      own.closePath();
      if (pts.length > big.length) big = pts;
      rings.push({
        id: (f.properties as { id?: string } | null)?.id ?? "",
        pts,
      });
    }
    const id = (f.properties as { id?: string } | null)?.id;
    if (id && big.length) shapes.set(id, { path: own, box: ob });
    if (id && big.length)
      states.push({
        id,
        x: big.reduce((a, p) => a + p.x, 0) / big.length,
        y: big.reduce((a, p) => a + p.y, 0) / big.length,
      });
  }
  return { path, box: [x0, y0, x1, y1], states, shapes, rings };
}

/** The lower 48's outline (cached for a day), or null while it loads. */
export function useLand(): { land: Land | null; failed: boolean } {
  const { data, failed } = useFeed<AreaData>("/api/maps/conus", 86_400_000);
  const land = useMemo(() => (data ? buildLand(data) : null), [data]);
  return { land, failed };
}

/**
 * Where the picture goes: below the TV's title (which takes the top corner), above the
 * bottom edge, with a margin all round.
 */
export function stageBox(
  h: HudCtx,
  o: { top?: number; bottom?: number } = {},
): Box {
  // Never under the title block (about 250 units tall with a two line subtitle): a fraction of
  // the height alone ran into it on a 4:5 feed picture (fix list 18).
  const top = Math.max(
    h.h * (o.top ?? (h.portrait ? 0.14 : 0.25)),
    // A square picture wraps a long title onto two lines.
    (h.w / h.h > 0.9 && h.w / h.h < 1.3 ? 370 : 250) * h.u,
  );
  const bottom = h.h * (o.bottom ?? (h.portrait ? 0.92 : 0.94));
  const m = (h.portrait ? 40 : 90) * h.u;
  return { x: m, y: top, w: h.w - 2 * m, h: Math.max(10, bottom - top) };
}

/**
 * The usual two-part layout of a map clip: the map and a side area for the clock, plate and
 * legend. Tall pictures put the side area under the map; wide ones put it beside.
 */
export function splitStage(
  h: HudCtx,
  aspect: number,
  o: { top?: number; bottom?: number; mapShare?: number } = {},
): { map: Box; side: Box } {
  const s = stageBox(h, o);
  const gap = 36 * h.u;
  if (h.portrait) {
    const mh = Math.min(s.w / aspect, s.h * 0.5);
    const mw = mh * aspect;
    return {
      map: { x: s.x + (s.w - mw) / 2, y: s.y, w: mw, h: mh },
      side: { x: s.x, y: s.y + mh + gap, w: s.w, h: s.h - mh - gap },
    };
  }
  const mw = Math.min(s.w * (o.mapShare ?? 0.6), s.h * aspect);
  const mh = mw / aspect;
  return {
    map: { x: s.x, y: s.y + (s.h - mh) / 2, w: mw, h: mh },
    side: {
      x: s.x + mw + gap + 8 * h.u,
      y: s.y,
      w: s.w - mw - gap - 8 * h.u,
      h: s.h,
    },
  };
}

/** The scale and offset that fit `area` (Albers units) in the middle of `box`. */
export function fitFrame(
  box: Box,
  area: [number, number, number, number],
): Frame {
  const aw = area[2] - area[0];
  const ah = area[3] - area[1];
  const k = Math.min(box.w / aw, box.h / ah);
  return {
    k,
    x: box.x + (box.w - aw * k) / 2 - area[0] * k,
    y: box.y + (box.h - ah * k) / 2 - area[1] * k,
  };
}

/** A longitude and latitude on the canvas. */
export function onFrame(f: Frame, lon: number, lat: number): [number, number] {
  const p = projectIn(0, lon, lat);
  return [f.x + p.x * f.k, f.y + p.y * f.k];
}

/** Runs `fn` with the canvas set to the Albers picture's own units. */
export function inFrame(g: CanvasRenderingContext2D, f: Frame, fn: () => void) {
  g.save();
  g.translate(f.x, f.y);
  g.scale(f.k, f.k);
  fn();
  g.restore();
}

/* The land is drawn once per size and laid on every frame after. */
const lands = new WeakMap<Land, { key: string; cv: HTMLCanvasElement }>();

/** The country as a lit, softly glowing shape: laid on the picture (`drawImage`) every frame. */
export function drawLand(
  h: HudCtx,
  f: Frame,
  land: Land,
  o: { fill: string; line: string; glow?: string; fade?: number },
) {
  const { g, w, h: H, u } = h;
  const dpr = g.getTransform().a || 1;
  const key = `${w}x${H}|${dpr}|${f.k.toFixed(3)}|${o.fill}|${o.line}|${o.glow ?? ""}`;
  let c = lands.get(land);
  if (!c || c.key !== key) {
    const cv = document.createElement("canvas");
    cv.width = Math.round(w * dpr);
    cv.height = Math.round(H * dpr);
    const q = cv.getContext("2d");
    if (q) {
      q.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (o.glow) {
        q.save();
        q.translate(f.x, f.y);
        q.scale(f.k, f.k);
        q.shadowColor = o.glow;
        q.shadowBlur = 38 * u;
        q.fillStyle = o.fill;
        q.fill(land.path);
        q.restore();
      }
      q.save();
      q.translate(f.x, f.y);
      q.scale(f.k, f.k);
      q.fillStyle = o.fill;
      q.fill(land.path);
      q.lineJoin = "round";
      q.lineWidth = (1.4 * u) / f.k;
      q.strokeStyle = o.line;
      q.stroke(land.path);
      q.restore();
    }
    c = { key, cv };
    lands.set(land, c);
  }
  g.save();
  g.globalAlpha = o.fade ?? 1;
  g.drawImage(c.cv, 0, 0, w, H);
  g.restore();
}

/* ---------- The stage */

/**
 * The dark ground every clip sits on: a deep gradient, two slow glows of the clip's own tint,
 * a faint grid of dots and a vignette, so a quiet moment still has depth.
 */
export function stage(h: HudCtx, tint: string, ground = "#05080f") {
  const { g, w, h: H, u, sec } = h;
  const base = g.createLinearGradient(0, 0, 0, H);
  base.addColorStop(0, ground);
  base.addColorStop(1, "#010205");
  g.fillStyle = base;
  g.fillRect(0, 0, w, H);
  const r = Math.max(w, H) * 0.62;
  const glow = (cx: number, cy: number, a: number) => {
    const rg = g.createRadialGradient(cx, cy, 0, cx, cy, r);
    rg.addColorStop(0, alpha(tint, a));
    rg.addColorStop(1, alpha(tint, 0));
    g.fillStyle = rg;
    g.fillRect(0, 0, w, H);
  };
  glow(w * (0.25 + 0.08 * Math.sin(sec * 0.35)), H * 0.55, 0.16);
  glow(w * (0.8 + 0.06 * Math.cos(sec * 0.28)), H * 0.8, 0.1);
  g.fillStyle = "rgba(255,255,255,0.045)";
  const step = 54 * u;
  for (let y = step / 2; y < H; y += step)
    for (let x = step / 2; x < w; x += step) g.fillRect(x, y, 2 * u, 2 * u);
  const v = g.createRadialGradient(
    w / 2,
    H / 2,
    Math.min(w, H) * 0.35,
    w / 2,
    H / 2,
    Math.max(w, H) * 0.78,
  );
  v.addColorStop(0, "rgba(0,0,0,0)");
  v.addColorStop(1, "rgba(0,0,0,0.62)");
  g.fillStyle = v;
  g.fillRect(0, 0, w, H);
}

/* ---------- Timing */

/** 0 to 1 between two moments of the clip (not eased). */
export const span = (sec: number, from: number, len: number) =>
  Math.min(1, Math.max(0, (sec - from) / len));

/** Eased 0 to 1 between two moments of the clip. */
export const into = (sec: number, from: number, len: number) =>
  ease(span(sec, from, len));

/** A number that counts up to `value` between two moments. */
export const countUp = (
  value: number,
  sec: number,
  from: number,
  len: number,
) => Math.round(value * into(sec, from, len));

/* ---------- Pieces */

/** A rounded plate with a colored rim. */
export function plate(
  h: HudCtx,
  x: number,
  y: number,
  w: number,
  ht: number,
  o: { panel: string; edge: string; a?: number; r?: number; glow?: boolean },
) {
  const { g, u } = h;
  g.save();
  if (o.glow) {
    g.shadowColor = o.edge;
    g.shadowBlur = 26 * u;
  }
  rr(g, x, y, w, ht, (o.r ?? 20) * u);
  g.fillStyle = alpha(o.panel, o.a ?? 0.9);
  g.fill();
  g.shadowBlur = 0;
  g.lineWidth = 2 * u;
  g.strokeStyle = alpha(o.edge, 0.9);
  g.stroke();
  g.restore();
}

/** A big number with a small label under it, centered on `cx`. */
export function stat(
  h: HudCtx,
  cx: number,
  y: number,
  value: string,
  label: string,
  color: string,
  size = 84,
) {
  const { g, u } = h;
  g.save();
  g.textAlign = "center";
  g.textBaseline = "alphabetic";
  g.font = `800 ${size * u}px ${h.font.display}`;
  g.shadowColor = color;
  g.shadowBlur = 22 * u;
  g.fillStyle = color;
  g.fillText(value, cx, y);
  g.shadowBlur = 0;
  g.font = `700 ${Math.max(13, size * 0.2) * u}px ${h.font.mono}`;
  g.letterSpacing = `${2 * u}px`;
  g.fillStyle = alpha(h.ink, 0.74);
  g.fillText(label, cx, y + size * 0.34 * u);
  g.letterSpacing = "0px";
  g.restore();
}

/** A pulse ring and a lit dot at a point: `age` is seconds since it was born. */
export function ping(
  h: HudCtx,
  x: number,
  y: number,
  age: number,
  color: string,
  o: { r?: number; ring?: number; keep?: number } = {},
) {
  if (age < 0) return;
  const { g, u } = h;
  const r = (o.r ?? 5) * u;
  const ring = o.ring ?? 0.9;
  const keep = o.keep ?? 0.62;
  if (age < ring) {
    const k = age / ring;
    g.save();
    g.globalAlpha = (1 - k) * 0.9;
    g.beginPath();
    g.arc(x, y, r + k * r * 7, 0, Math.PI * 2);
    g.lineWidth = 2.2 * u * (1 - k) + 0.6 * u;
    g.strokeStyle = color;
    g.stroke();
    g.restore();
  }
  g.save();
  const hot = Math.max(0, 1 - age / 0.7);
  g.globalAlpha = keep + (1 - keep) * hot;
  // A cooled dot needs no glow (a busy day has hundreds on screen).
  if (hot > 0) {
    g.shadowColor = color;
    g.shadowBlur = (4 + 14 * hot) * u;
  }
  g.beginPath();
  g.arc(x, y, r * (1 + 0.7 * hot), 0, Math.PI * 2);
  g.fillStyle = hot > 0.4 ? "#fff" : color;
  g.fill();
  g.restore();
}

/** Small spaced capitals, the way every clip labels things. */
export function tag(
  h: HudCtx,
  txt: string,
  x: number,
  y: number,
  o: {
    size?: number;
    color?: string;
    align?: CanvasTextAlign;
    a?: number;
  } = {},
) {
  const { g, u } = h;
  g.save();
  g.textAlign = o.align ?? "left";
  g.textBaseline = "alphabetic";
  g.font = `700 ${(o.size ?? 15) * u}px ${h.font.mono}`;
  g.letterSpacing = `${2 * u}px`;
  g.fillStyle = o.color ?? alpha(h.ink, o.a ?? 0.7);
  g.fillText(txt, x, y);
  g.restore();
}

/** Heading text in the display face. */
export function title(
  h: HudCtx,
  txt: string,
  x: number,
  y: number,
  o: {
    size?: number;
    color?: string;
    align?: CanvasTextAlign;
    glow?: string;
  } = {},
) {
  const { g, u } = h;
  g.save();
  g.textAlign = o.align ?? "left";
  g.textBaseline = "alphabetic";
  g.font = `800 ${(o.size ?? 40) * u}px ${h.font.display}`;
  if (o.glow) {
    g.shadowColor = o.glow;
    g.shadowBlur = 20 * u;
  }
  g.fillStyle = o.color ?? h.ink;
  g.fillText(txt, x, y);
  g.restore();
}
