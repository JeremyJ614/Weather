"use client";

import { useEffect, useMemo } from "react";
import { projectIn } from "@/lib/map/usAlbers";
import { STATE_NAMES } from "@/lib/geo/stateNames";
import { tvc } from "@/lib/tv/colors";
import { useColors, useFeed, useScene } from "../core";
import { Empty, useDone } from "./PlaceKit";
import { useArea } from "./video/area";
import { Hud, alpha, ease, haloText, rr, type HudCtx } from "./video/clip";
import {
  ringsOf,
  into,
  plate,
  span,
  stageBox,
  stage,
  tag,
  useLand,
  type Box,
  type Geo,
} from "./video/kit";
import {
  advice,
  localClock,
  localDay,
  pathBox,
  pickWarning,
  type Warn,
} from "./video/warn";

/**
 * Breaking Warning Card (Jay's Social Corner, upgrade list Z2 21): the most dangerous live
 * warning as a news flash. A red BREAKING banner slams in, the map drops from the whole country
 * onto the warning's own shape with its counties and cities, the cities in its path light up one
 * by one, and the card names the event, the time it runs until, the time left and what to do.
 * The warning is read live, so the clip always shows what is in force.
 */
export const WARNING_CARD_CLIP = 14;
const ZOOM_AT = 1.1;
const ZOOM_LEN = 2.3;

const clockLeft = (ms: number) => {
  const m = Math.max(0, Math.round(ms / 60_000));
  if (m >= 2880)
    return `${Math.floor(m / 1440)} DAYS ${Math.round((m % 1440) / 60)} HR LEFT`;
  if (m >= 60) return `${Math.floor(m / 60)} HR ${m % 60} MIN LEFT`;
  return `${m} MIN LEFT`;
};

function layout(h: HudCtx): { map: Box; card: Box } {
  const s = stageBox(h);
  const gap = 28 * h.u;
  if (h.portrait) {
    const mh = s.h * 0.56;
    return {
      map: { x: s.x, y: s.y, w: s.w, h: mh },
      card: { x: s.x, y: s.y + mh + gap, w: s.w, h: s.h - mh - gap },
    };
  }
  const mw = s.w * 0.56;
  return {
    map: { x: s.x, y: s.y, w: mw, h: s.h },
    card: { x: s.x + mw + 48 * h.u, y: s.y, w: s.w - mw - 48 * h.u, h: s.h },
  };
}

export default function WarningCard() {
  const ctx = useScene();
  const colors = useColors();
  const kind = String(ctx.opt.kind ?? "auto");
  const { land, failed: noLand } = useLand();
  const { data, failed } = useFeed<{ items: Warn[] }>("/api/warnings", 60_000);
  const w = useMemo(() => {
    if (!data || !land) return null;
    const [x0, y0, x1, y1] = land.box;
    // Only a warning the lower 48 map can show: its shape sits on it, or its states do.
    const placed = (x: Warn) => {
      const b = x.d ? pathBox(x.d) : null;
      return b
        ? (b[0] + b[2]) / 2 > x0 - 8 &&
            (b[0] + b[2]) / 2 < x1 + 8 &&
            (b[1] + b[3]) / 2 > y0 - 8 &&
            (b[1] + b[3]) / 2 < y1 + 8
        : x.states.some((s) => land.shapes.has(s));
    };
    return pickWarning(data.items ?? [], kind, placed);
  }, [data, land, kind]);
  const own = useMemo(
    () =>
      w && land ? w.states.filter((s) => land.shapes.has(s)).slice(0, 3) : [],
    [w, land],
  );
  // Counties and cities around a drawn warning (a zone warning shows its states whole).
  const { data: area } = useArea(w?.d && own.length ? own.join(",") : "");

  const geo = useMemo(() => {
    if (!w || !land) return null;
    const poly = w.d ? new Path2D(w.d) : null;
    let box = w.d ? pathBox(w.d) : null;
    if (!box) {
      const bs = own.map((s) => land.shapes.get(s)!.box);
      if (!bs.length) return null;
      box = [
        Math.min(...bs.map((b) => b[0])),
        Math.min(...bs.map((b) => b[1])),
        Math.max(...bs.map((b) => b[2])),
        Math.max(...bs.map((b) => b[3])),
      ];
    }
    const counties = new Path2D();
    for (const f of area?.counties.features ?? [])
      for (const ring of ringsOf(f.geometry as Geo)) {
        ring.forEach(([lon, lat], i) => {
          const p = projectIn(0, lon, lat);
          if (i === 0) counties.moveTo(p.x, p.y);
          else counties.lineTo(p.x, p.y);
        });
        counties.closePath();
      }
    const probe = document.createElement("canvas").getContext("2d");
    const cities = (area?.cities ?? [])
      .map((c) => {
        const p = projectIn(0, c.lon, c.lat);
        return {
          name: c.n,
          pop: c.pop,
          x: p.x,
          y: p.y,
          inside: !!(poly && probe && probe.isPointInPath(poly, p.x, p.y)),
        };
      })
      .sort((a, b) => b.pop - a.pop);
    const path = cities.filter((c) => c.inside);
    return { poly, box, counties, cities, path };
  }, [w, land, own, area]);

  useDone((!!land && !!data) || failed || noLand);

  useEffect(() => {
    if (!w) return;
    const words = w.event.split(" ");
    const at = w.area.split(";")[0]?.trim();
    ctx.title({
      kick: "Breaking",
      title:
        words.length > 1
          ? `${words.slice(0, -1).join(" ")}|${words[words.length - 1]}`
          : `|${w.event}`,
      sub: `${at}${w.states.length && !/, [A-Z]{2}$/.test(at ?? "") ? `, ${w.states.slice(0, 3).join(", ")}` : ""} · until ${localClock(w.expires, w.headline)}`,
    });
    // ctx.title is stable for this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [w]);

  if (!land || !data)
    return failed || noLand ? (
      <Empty
        title="Warnings are unavailable"
        text="The warning feed could not be read just now."
      />
    ) : null;
  if (!w || !geo)
    return (
      <Empty
        title="No active warning"
        text="There is no live warning of that kind in force right now."
      />
    );

  const red = tvc(colors, "tv:vw:breaking");
  const act = tvc(colors, "tv:vw:action");
  const pds = tvc(colors, "tv:vid:pds");
  const panel = tvc(colors, "tv:vid:panel");
  const edge = tvc(colors, "tv:vid:edge");
  const tone = w.pds ? pds : w.color || act;
  const todo = advice(w.event);
  const until = localClock(w.expires, w.headline);
  const sentMs = Date.parse(w.sent);
  const expMs = Date.parse(w.expires);
  const sameDay = w.sent.slice(0, 10) === w.expires.slice(0, 10);
  const areas = w.area
    .split(";")
    .map((x) => x.trim())
    .filter(Boolean);
  const [lx0, ly0, lx1, ly1] = land.box;
  const [bx0, by0, bx1, by1] = geo.box;
  const cx = (bx0 + bx1) / 2;
  const cy = (by0 + by1) / 2;

  const draw = (h: HudCtx) => {
    const { g, u, sec } = h;
    const L = layout(h);
    const m = L.map;
    const pulse = 0.5 + 0.5 * Math.sin(sec * 5.2);
    const flash = Math.max(0, 1 - sec / 0.45);
    const zoom = ease(span(sec, ZOOM_AT, ZOOM_LEN));
    // The camera: from the whole country to the warning, geometric in scale.
    const k0 = Math.min(m.w / (lx1 - lx0), m.h / (ly1 - ly0));
    const viewW = Math.max(62, (bx1 - bx0) * 2.1 + 12);
    const viewH = Math.max(62 * (m.h / m.w), (by1 - by0) * 2.1 + 12);
    const k1 = Math.min(m.w / viewW, m.h / viewH);
    const k = Math.exp(Math.log(k0) + (Math.log(k1) - Math.log(k0)) * zoom);
    const ox = ((lx0 + lx1) / 2) * (1 - zoom) + cx * zoom;
    const oy = ((ly0 + ly1) / 2) * (1 - zoom) + cy * zoom;
    const fx = m.x + m.w / 2 - ox * k;
    const fy = m.y + m.h / 2 - oy * k;
    const sx = (x: number) => fx + x * k;
    const sy = (y: number) => fy + y * k;

    stage(h, red, "#070509");

    // ----- the map window
    g.save();
    rr(g, m.x, m.y, m.w, m.h, 26 * u);
    g.fillStyle = "#05070d";
    g.fill();
    g.clip();
    g.save();
    g.translate(fx, fy);
    g.scale(k, k);
    g.lineJoin = "round";
    g.fillStyle = "rgba(130,160,210,0.11)";
    g.fill(land.path);
    g.lineWidth = (1.3 * u) / k;
    g.strokeStyle = "rgba(190,215,255,0.34)";
    g.stroke(land.path);
    if (zoom > 0.02 && area) {
      g.lineWidth = (1 * u) / k;
      g.strokeStyle = `rgba(255,255,255,${0.17 * zoom})`;
      g.stroke(geo.counties);
    }
    // A warning given by zones has no shape of its own: its states are outlined, not filled.
    if (!geo.poly)
      for (const s of own) {
        const sh = land.shapes.get(s)!;
        g.fillStyle = alpha(tone, 0.06 + 0.05 * pulse);
        g.fill(sh.path);
        g.lineWidth = (3 * u) / k;
        g.strokeStyle = alpha(tone, 0.9);
        g.setLineDash([(14 * u) / k, (9 * u) / k]);
        g.lineDashOffset = (-sec * 30 * u) / k;
        g.stroke(sh.path);
        g.setLineDash([]);
      }
    if (geo.poly) {
      const grow = into(sec, 0.15, 0.7);
      g.fillStyle = alpha(tone, (0.16 + 0.14 * pulse) * grow);
      g.fill(geo.poly);
      g.lineWidth = (7 * u) / k;
      g.strokeStyle = alpha(tone, 0.28 * grow);
      g.shadowColor = tone;
      g.shadowBlur = 26 * u;
      g.stroke(geo.poly);
      g.shadowBlur = 0;
      g.lineWidth = (3.4 * u) / k;
      g.strokeStyle = alpha("#ffffff", 0.95 * grow);
      g.setLineDash([(16 * u) / k, (9 * u) / k]);
      g.lineDashOffset = (-sec * 38 * u) / k;
      g.stroke(geo.poly);
      g.setLineDash([]);
    }
    g.restore();

    // A beacon over the warning while the whole country shows: rings spreading out of it.
    const beacon = 1 - zoom;
    if (beacon > 0.02) {
      for (let i = 0; i < 3; i++) {
        const a = (((sec * 0.8 + i / 3) % 1) + 1) % 1;
        g.beginPath();
        g.arc(sx(cx), sy(cy), (10 + a * 90) * u, 0, Math.PI * 2);
        g.lineWidth = 3.4 * u * (1 - a) + 0.8 * u;
        g.strokeStyle = alpha(tone, (1 - a) * beacon);
        g.stroke();
      }
      g.beginPath();
      g.arc(sx(cx), sy(cy), 9 * u, 0, Math.PI * 2);
      g.fillStyle = alpha("#ffffff", beacon);
      g.shadowColor = tone;
      g.shadowBlur = 22 * u;
      g.fill();
      g.shadowBlur = 0;
    }

    if (!geo.poly) {
      const a = into(sec, 1.2, 0.8);
      const names = own.map((q) => STATE_NAMES[q] ?? q).join(", ");
      g.save();
      g.globalAlpha = a;
      g.font = `800 ${28 * u}px ${h.font.display}`;
      const txt = `PARTS OF ${names.toUpperCase()}`;
      const tw = g.measureText(txt).width + 36 * u;
      rr(g, m.x + 24 * u, m.y + m.h - 70 * u, tw, 46 * u, 14 * u);
      g.fillStyle = alpha(panel, 0.92);
      g.fill();
      g.lineWidth = 2 * u;
      g.strokeStyle = alpha(tone, 0.9);
      g.stroke();
      g.fillStyle = h.ink;
      g.textAlign = "left";
      g.textBaseline = "middle";
      g.fillText(txt, m.x + 42 * u, m.y + m.h - 46 * u);
      g.restore();
    }

    // Cities: the ones in the path light up one by one; a few others give the place its bearings.
    const cityA = into(sec, ZOOM_AT + ZOOM_LEN - 0.4, 0.8);
    if (cityA > 0 && geo.cities.length) {
      const taken: Box[] = [];
      const fit = (x: number, y: number, wd: number) => {
        const r = { x: x - wd / 2, y: y - 40 * u, w: wd, h: 36 * u };
        const hit = taken.some(
          (t) =>
            r.x < t.x + t.w &&
            r.x + r.w > t.x &&
            r.y < t.y + t.h &&
            r.y + r.h > t.y,
        );
        if (!hit) taken.push(r);
        return !hit;
      };
      let shown = 0;
      let lit = 0;
      for (const c of geo.cities) {
        const x = sx(c.x);
        const y = sy(c.y);
        if (
          x < m.x + 30 * u ||
          x > m.x + m.w - 30 * u ||
          y < m.y + 70 * u ||
          y > m.y + m.h - 24 * u
        )
          continue;
        const order = c.inside ? lit++ : -1;
        if (!c.inside && shown >= 9) continue;
        const born = c.inside
          ? ZOOM_AT + ZOOM_LEN + 0.2 + order * 0.35
          : ZOOM_AT + ZOOM_LEN;
        const a = c.inside ? into(sec, born, 0.45) : cityA;
        if (a <= 0) continue;
        g.font = `800 ${(c.inside ? 30 : 23) * u}px ${h.font.display}`;
        const wd = g.measureText(c.name).width + 20 * u;
        if (!fit(x, y, wd)) continue;
        if (!c.inside) shown++;
        g.save();
        g.globalAlpha = a;
        g.beginPath();
        g.arc(
          x,
          y,
          (c.inside ? 7.5 : 4.5) * u * (c.inside ? 1 + 0.4 * (1 - a) : 1),
          0,
          Math.PI * 2,
        );
        g.fillStyle = c.inside ? "#fff" : alpha(h.ink, 0.8);
        if (c.inside) {
          g.shadowColor = tone;
          g.shadowBlur = 14 * u;
        }
        g.fill();
        g.restore();
        g.save();
        g.globalAlpha = a;
        haloText(h, c.name, x, y - 14 * u - (1 - a) * 8 * u, {
          size: c.inside ? 30 : 23,
          color: c.inside ? "#fff" : alpha(h.ink, 0.85),
          align: "center",
        });
        g.restore();
      }
    }
    g.restore();
    // The window's rim.
    g.save();
    rr(g, m.x, m.y, m.w, m.h, 26 * u);
    g.lineWidth = 2.4 * u;
    g.strokeStyle = alpha(tone, 0.8);
    g.shadowColor = tone;
    g.shadowBlur = 20 * u;
    g.stroke();
    g.restore();

    // ----- the BREAKING banner slams in over the top of the map
    {
      const t = span(sec, 0.05, 0.32);
      const slam = t < 1 ? -(1 - ease(t)) * (m.w + 80 * u) : 0;
      const shake =
        sec < 0.6 ? Math.sin(sec * 90) * 5 * u * (1 - sec / 0.6) : 0;
      const bh = 66 * u;
      g.save();
      rr(g, m.x, m.y, m.w, m.h, 26 * u);
      g.clip();
      g.translate(slam + shake, shake * 0.4);
      g.fillStyle = red;
      g.fillRect(m.x, m.y, m.w, bh);
      const sh = g.createLinearGradient(0, m.y, 0, m.y + bh);
      sh.addColorStop(0, "rgba(255,255,255,0.28)");
      sh.addColorStop(0.5, "rgba(255,255,255,0)");
      sh.addColorStop(1, "rgba(0,0,0,0.3)");
      g.fillStyle = sh;
      g.fillRect(m.x, m.y, m.w, bh);
      g.textBaseline = "middle";
      g.textAlign = "left";
      g.font = `800 ${46 * u}px ${h.font.display}`;
      g.letterSpacing = `${4 * u}px`;
      g.fillStyle = "#fff";
      g.fillText("BREAKING", m.x + 26 * u, m.y + bh / 2 + 2 * u);
      g.letterSpacing = "0px";
      g.textAlign = "right";
      g.font = `700 ${15 * u}px ${h.font.mono}`;
      g.letterSpacing = `${2.4 * u}px`;
      g.fillStyle = "rgba(255,255,255,0.92)";
      g.fillText(
        "NATIONAL WEATHER SERVICE",
        m.x + m.w - 26 * u,
        m.y + bh / 2 + 1 * u,
      );
      g.letterSpacing = "0px";
      // A light moving along the banner.
      const sweep = ((sec * 0.55) % 1) * (m.w + 200 * u) - 100 * u;
      const lg = g.createLinearGradient(
        m.x + sweep - 70 * u,
        0,
        m.x + sweep + 70 * u,
        0,
      );
      lg.addColorStop(0, "rgba(255,255,255,0)");
      lg.addColorStop(0.5, "rgba(255,255,255,0.26)");
      lg.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = lg;
      g.fillRect(m.x, m.y, m.w, bh);
      g.restore();
    }

    // ----- the card
    {
      const c = L.card;
      const a = into(sec, 0.35, 0.6);
      const sc = h.portrait ? 1 : Math.min(1, c.w / (900 * u));
      g.save();
      g.globalAlpha = a;
      g.translate(0, (1 - a) * 30 * u);
      g.textBaseline = "alphabetic";
      g.textAlign = "left";
      // The event, sized to fit.
      let size = (h.portrait ? 88 : 78) * sc;
      g.font = `800 ${size * u}px ${h.font.display}`;
      const ev = w.event.toUpperCase();
      while (g.measureText(ev).width > c.w && size > 40) {
        size -= 2;
        g.font = `800 ${size * u}px ${h.font.display}`;
      }
      let y = c.y + size * u * 0.92;
      g.fillStyle = tone;
      g.shadowColor = tone;
      g.shadowBlur = 24 * u;
      g.fillText(ev, c.x, y);
      g.shadowBlur = 0;
      if (w.pds) {
        y += 18 * u;
        g.font = `700 ${16 * u}px ${h.font.mono}`;
        g.letterSpacing = `${2.4 * u}px`;
        const t = "PARTICULARLY DANGEROUS SITUATION";
        const pw = g.measureText(t).width + 30 * u;
        rr(g, c.x, y, pw, 34 * u, 17 * u);
        g.fillStyle = pds;
        g.fill();
        g.fillStyle = "#12020f";
        g.fillText(t, c.x + 15 * u, y + 23 * u);
        g.letterSpacing = "0px";
        y += 34 * u;
      }
      // Until when, and how long is left.
      y += 62 * u * sc;
      g.font = `800 ${58 * sc * u}px ${h.font.display}`;
      g.fillStyle = h.ink;
      const day = sameDay ? "" : `${localDay(w.expires)} `;
      g.fillText(`UNTIL ${day}${until}`, c.x, y);
      const left = Math.max(0, expMs - Date.now());
      const total = Math.max(1, expMs - sentMs);
      const frac = Math.min(1, left / total) * into(sec, 0.8, 0.9);
      y += 34 * u * sc;
      const bw = c.w;
      rr(g, c.x, y, bw, 12 * u, 6 * u);
      g.fillStyle = alpha(h.ink, 0.16);
      g.fill();
      rr(g, c.x, y, Math.max(12 * u, bw * frac), 12 * u, 6 * u);
      g.fillStyle = tone;
      g.shadowColor = tone;
      g.shadowBlur = 12 * u;
      g.fill();
      g.shadowBlur = 0;
      tag(
        h,
        Number.isFinite(expMs) ? clockLeft(left) : "IN FORCE",
        c.x,
        y + 40 * u,
        {
          size: 16,
          a: 0.85,
        },
      );
      tag(
        h,
        `ISSUED BY NWS ${w.sender.toUpperCase()}`.slice(0, 46),
        c.x + c.w,
        y + 40 * u,
        {
          size: 13,
          align: "right",
          a: 0.5,
        },
      );
      y += 92 * u * sc;
      // The cities in its path, or the places it covers.
      const lines = geo.path.length
        ? geo.path.slice(0, 6).map((q) => q.name)
        : areas.slice(0, 4);
      tag(h, geo.path.length ? "IN ITS PATH" : "AREAS", c.x, y, {
        size: 15,
        color: edge,
      });
      y += 14 * u;
      g.font = `800 ${(h.portrait ? 40 : 34) * u}px ${h.font.display}`;
      let line = "";
      let ly = y + 38 * u;
      const shownN = Math.ceil(
        lines.length * into(sec, ZOOM_AT + ZOOM_LEN, 1.6),
      );
      lines.slice(0, Math.max(1, shownN)).forEach((nm, i) => {
        const part = i ? `  ·  ${nm}` : nm;
        if (g.measureText(line + part).width > c.w && line) {
          g.fillStyle = h.ink;
          g.fillText(line, c.x, ly);
          ly += 48 * u;
          line = nm;
        } else line += part;
      });
      g.fillStyle = h.ink;
      g.fillText(line, c.x, ly);
      g.restore();

      // The call to action, pulsing at the foot of the card.
      const aa = into(sec, 5, 0.6);
      if (aa > 0) {
        const ph = (h.portrait ? 150 : 130) * u;
        const py = c.y + c.h - ph + (1 - aa) * 26 * u;
        g.save();
        g.globalAlpha = aa;
        plate(h, c.x, py, c.w, ph, { panel, edge: act, a: 0.95, glow: true });
        g.fillStyle = alpha(act, 0.1 + 0.14 * pulse);
        rr(g, c.x, py, c.w, ph, 20 * u);
        g.fill();
        g.textAlign = "center";
        g.textBaseline = "alphabetic";
        g.font = `800 ${(h.portrait ? 62 : 50) * u}px ${h.font.display}`;
        let ts = h.portrait ? 62 : 50;
        while (g.measureText(todo.big).width > c.w - 40 * u && ts > 24) {
          ts -= 2;
          g.font = `800 ${ts * u}px ${h.font.display}`;
        }
        g.fillStyle = act;
        g.shadowColor = act;
        g.shadowBlur = 18 * u;
        g.fillText(todo.big, c.x + c.w / 2, py + ph * 0.52);
        g.shadowBlur = 0;
        g.font = `500 ${(h.portrait ? 25 : 21) * u}px ${h.font.body}`;
        g.fillStyle = alpha(h.ink, 0.86);
        g.fillText(todo.small, c.x + c.w / 2, py + ph * 0.8, c.w - 36 * u);
        g.restore();
      }
    }

    // The flash as it breaks.
    if (flash > 0) {
      g.fillStyle = `rgba(255,255,255,${0.55 * flash})`;
      g.fillRect(0, 0, h.w, h.h);
    }
  };

  return <Hud draw={draw} />;
}
