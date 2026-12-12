"use client";

import { useEffect, useMemo } from "react";
import {
  compassPoint,
  moonIllumination,
  moonPosition,
  sunPosition,
} from "@/lib/sky/astro";
import { NAKED_EYE_PLANETS, planetPosition } from "@/lib/sky/planets";
import { air, bandOf, darkness, moonCost, skyScore } from "@/lib/sky/score";
import { tvc } from "@/lib/tv/colors";
import { useColors, useScene } from "../core";
import { Empty, useDone, usePlace } from "./PlaceKit";
import { Hud, alpha, lift, rr, type HudCtx } from "./video/clip";
import {
  countUp,
  into,
  plate,
  span,
  stage,
  stageBox,
  tag,
  type Box,
} from "./video/kit";
import {
  bestMoment,
  lastSunset,
  limitMag,
  skyXY,
  starField,
} from "./video/night";
import { cloud, horizon, mix, rng } from "./video/skyart";
import {
  blendAt,
  clock,
  hourOf,
  inputsAt,
  useSky,
  useTonight,
} from "./video/skydata";

/**
 * Stargazing Tonight (Jay's Social Corner, upgrade list Z2 18): the night sky over the place as a
 * time lapse from dusk to the best moment, with the stars the sky can really show (more of them
 * as the air is cleaner and the moon is out of the way), the moon in its true phase and place,
 * the clouds the forecast brings, and the planets that are up. The same score as the Star Gazing
 * page, hour by hour, with the best window marked.
 */
export const STARGAZING_CLIP = 16;
const LAPSE_AT = 0.7;
const LAPSE_LEN = 8.6;
const STARS = starField();
const SHOOTERS = [3.4, 8.2, 12.6];

const LINES: Record<string, string> = {
  pristine: "Stars to the horizon, the Milky Way too",
  excellent: "A sky worth driving out for",
  good: "Bright stars and the planets",
  poor: "Only the brightest will show",
  washed: "Mostly washed out tonight",
  none: "Not a night for the stars",
};

function layout(h: HudCtx): { sky: Box; card: Box } {
  const s = stageBox(h);
  const gap = 28 * h.u;
  if (h.portrait) {
    const sh = s.h * 0.46;
    return {
      sky: { x: s.x, y: s.y, w: s.w, h: sh },
      card: { x: s.x, y: s.y + sh + gap, w: s.w, h: s.h - sh - gap },
    };
  }
  const sw = s.w * 0.56;
  return {
    sky: { x: s.x, y: s.y, w: sw, h: s.h },
    card: { x: s.x + sw + 48 * h.u, y: s.y, w: s.w - sw - 48 * h.u, h: s.h },
  };
}

/** The moon's lit part for a fraction lit and a side: the half disc on the lit side and the terminator. */
function moonLit(
  g: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  f: number,
  waxing: boolean,
) {
  const k = 1 - 2 * f;
  g.save();
  g.translate(cx, cy);
  if (!waxing) g.scale(-1, 1);
  g.beginPath();
  g.arc(0, 0, r, -Math.PI / 2, Math.PI / 2, false);
  if (k >= 0)
    g.ellipse(
      0,
      0,
      Math.max(0.01, k * r),
      r,
      0,
      Math.PI / 2,
      -Math.PI / 2,
      true,
    );
  else g.ellipse(0, 0, -k * r, r, 0, Math.PI / 2, Math.PI * 1.5, false);
  g.closePath();
  g.restore();
}

export default function Stargazing() {
  const ctx = useScene();
  const colors = useColors();
  const pl = usePlace();
  const { hourly, tz, failed, ready } = useSky(pl.lat, pl.lon);
  const night = useTonight(hourly, pl.lat, pl.lon);
  useDone(ready || failed);

  const info = useMemo(() => {
    if (!hourly || !night || !night.hours.length) return null;
    const bm = bestMoment(night.hours, pl.lat, pl.lon);
    if (!bm) return null;
    const hi =
      night.hours.find(
        (x) =>
          bm.mid.getTime() >= x.at.getTime() &&
          bm.mid.getTime() < x.at.getTime() + 3_600_000,
      ) ?? night.hours[0];
    const factors = skyScore(inputsAt(hourly, hi.i, pl.lat, pl.lon)).factors;
    const band = bandOf(bm.score);
    // Planets that are up at the best moment, the higher ones first.
    const planets = NAKED_EYE_PLANETS.map((p) => ({
      ...p,
      pos: planetPosition(p.name, bm.mid, pl.lat, pl.lon),
    }))
      .filter((p) => p.pos.altitude >= 8)
      .sort((a, b) => b.pos.altitude - a.pos.altitude)
      .slice(0, 3);
    return { bm, factors, band, planets };
  }, [hourly, night, pl.lat, pl.lon]);

  useEffect(() => {
    if (!night || !info) return;
    const d = night.win;
    ctx.title({
      kick: "Tonight's sky",
      title: "Stargazing|Tonight",
      sub:
        d.darkStart && d.darkEnd
          ? `${pl.label} · dark ${hourOf(d.darkStart, tz)} to ${hourOf(d.darkEnd, tz)}`
          : `${pl.label} · sunset to sunrise`,
    });
    // ctx.title is stable for this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [night, info, pl.label, tz]);

  if (!hourly || !night || !info)
    return ready || failed ? (
      <Empty
        title="No sky forecast"
        text="The sky forecast for this place could not be read."
      />
    ) : null;

  const panel = tvc(colors, "tv:vid:panel");
  const { bm, factors, band, planets } = info;
  const hours = night.hours;
  const score = bm.score;
  const tone = lift(band.color, 0.58);
  const midT = bm.mid.getTime();
  // The lapse starts at the evening's sunset, or four hours before the best moment when that is
  // later; a night already under way still gets the dusk (the hours it shows are the ones left).
  const sunset = lastSunset(night.win.start, pl.lat, pl.lon);
  const start = Math.max(
    sunset,
    Math.min(night.win.start.getTime(), midT - 4 * 3_600_000),
  );
  const chartA = hours[0].at.getTime();
  const chartB = hours[hours.length - 1].at.getTime() + 3_600_000;
  const fOf = (k: string) => factors.find((f) => f.key === k)?.value ?? 0;
  const meters: [string, number][] = [
    ["DARKNESS", fOf("darkness")],
    ["CLEAR OF CLOUD", fOf("cloud")],
    ["MOON OUT OF WAY", fOf("moon")],
    ["CLEAN AIR", fOf("air")],
  ];
  const bestA = bm.start.getTime();
  const bestB = bm.end.getTime();
  const line = LINES[band.key] ?? "";
  const mAtBest = moonPosition(bm.mid, pl.lat, pl.lon);
  const moonFrac = moonIllumination(bm.mid).fraction;

  const draw = (h: HudCtx) => {
    const { g, u, sec } = h;
    const L = layout(h);
    const w = L.sky;
    const intro = into(sec, 0, 0.7);
    const lapseEnd = LAPSE_AT + LAPSE_LEN;
    const p = span(sec, LAPSE_AT, LAPSE_LEN);
    const ep = p * p * (3 - 2 * p);
    const T = start + (midT - start) * ep;
    const when = new Date(T);
    const hold = Math.max(0, sec - lapseEnd);

    stage(h, "#3b4a9a", "#05060d");

    // ----- the sky window
    const hy = w.y + w.h * 0.86;
    const sunAlt = sunPosition(when, pl.lat, pl.lon).altitude;
    const sd = Math.min(1, Math.max(0, -sunAlt / 18));
    const dk = darkness(sunAlt);
    const mp = moonPosition(when, pl.lat, pl.lon);
    const mi = moonIllumination(when);
    const x = blendAt(hourly, when, pl.lat, pl.lon);
    const mFactor = moonCost(mp.altitude, mi.fraction);
    const lm = limitMag(
      dk,
      air(x.rh, x.rained ? 0.1 : 0, null),
      mFactor,
      x.cloud / 100,
    );

    g.save();
    g.globalAlpha = intro;
    rr(g, w.x, w.y, w.w, w.h, 26 * h.u);
    g.clip();
    const sky = g.createLinearGradient(0, w.y, 0, hy);
    sky.addColorStop(0, mix("#3a5ba0", "#03050d", Math.pow(sd, 0.6)));
    sky.addColorStop(0.6, mix("#7d5c90", "#070b1c", Math.pow(sd, 0.5)));
    sky.addColorStop(1, mix("#e8804e", "#0c1330", Math.pow(sd, 0.42)));
    g.fillStyle = sky;
    g.fillRect(w.x, w.y, w.w, w.h);
    // A faint airglow along the horizon on a deep night.
    const ag = g.createLinearGradient(0, hy - w.h * 0.25, 0, hy);
    ag.addColorStop(0, alpha("#2f7f6a", 0));
    ag.addColorStop(1, alpha("#2f7f6a", 0.2 * dk));
    g.fillStyle = ag;
    g.fillRect(w.x, hy - w.h * 0.25, w.w, w.h * 0.25);

    // The turning stars: the whole field turns a little about a point near the top.
    const px = w.x + w.w * 0.5;
    const py = w.y + w.h * 0.05;
    const R = Math.hypot(w.w * 0.5, w.h * 0.95);
    const rot =
      -(((T - start) / 3_600_000) * 15 * 0.45 + hold * 0.4) * (Math.PI / 180);
    const co = Math.cos(rot);
    const si = Math.sin(rot);
    const place = (sx: number, sy: number) => [
      px + (sx * co - sy * si) * R,
      py + (sx * si + sy * co) * R,
    ];
    // The Milky Way's glow, under the stars, strongest on a clear dark moonless sky.
    const mw =
      Math.min(1, Math.max(0, (lm - 4.7) / 1.4)) *
      (1 - 0.6 * mi.fraction * (mp.altitude > 0 ? 1 : 0.3));
    if (mw > 0.02) {
      g.save();
      g.globalCompositeOperation = "lighter";
      for (let i = -4; i <= 4; i++) {
        const t = i / 4.4;
        const [bx, by] = place(t * Math.cos(-0.5), t * Math.sin(-0.5));
        const rg = g.createRadialGradient(bx, by, 0, bx, by, R * 0.3);
        rg.addColorStop(0, alpha(i % 2 ? "#aebcff" : "#e0d4ff", 0.22 * mw));
        rg.addColorStop(1, "rgba(0,0,0,0)");
        g.fillStyle = rg;
        g.fillRect(w.x, w.y, w.w, hy - w.y);
      }
      g.restore();
    }
    // Moon glow washes the sky around it.
    const mxy = skyXY(mp.azimuth, mp.altitude, w, hy);
    const moonOn = mp.altitude > -1;
    if (moonOn && mi.fraction > 0.03) {
      const cxm = Math.min(w.x + w.w, Math.max(w.x, mxy.x));
      const cym = Math.min(hy, mxy.y);
      const wash = g.createRadialGradient(cxm, cym, 0, cxm, cym, w.w * 0.7);
      wash.addColorStop(
        0,
        alpha(
          "#7f9bdc",
          0.34 * mi.fraction * Math.min(1, (mp.altitude + 1) / 10),
        ),
      );
      wash.addColorStop(1, alpha("#7f9bdc", 0));
      g.fillStyle = wash;
      g.fillRect(w.x, w.y, w.w, hy - w.y);
    }

    // The stars: only those brighter than the faintest the sky can show.
    g.fillStyle = "#e8eeff";
    for (const s of STARS) {
      const vis = Math.min(1, Math.max(0, (lm - s.mag) / 0.9));
      if (vis <= 0) continue;
      const [sx, sy] = place(s.x, s.y);
      if (sx < w.x || sx > w.x + w.w || sy < w.y || sy > hy) continue;
      const low = Math.min(1, (hy - sy) / (w.h * 0.14));
      const tw = 0.78 + 0.22 * Math.sin(sec * (2.2 + s.ph * 3) + s.ph * 40);
      const a =
        vis *
        low *
        tw *
        (s.mw ? 0.7 : 1) *
        (0.4 + 0.6 * Math.min(1, (6.8 - s.mag) / 4));
      if (a < 0.03) continue;
      const rad = (1.3 + (6.8 - s.mag) * 0.4) * u;
      g.globalAlpha = intro * a;
      g.fillRect(sx - rad / 2, sy - rad / 2, rad, rad);
      if (s.mag < 1.7) {
        const gl = g.createRadialGradient(sx, sy, 0, sx, sy, rad * 3.2);
        gl.addColorStop(0, alpha("#cfe0ff", 0.4));
        gl.addColorStop(1, alpha("#cfe0ff", 0));
        g.fillStyle = gl;
        g.fillRect(sx - rad * 3.2, sy - rad * 3.2, rad * 6.4, rad * 6.4);
        g.fillStyle = "#e8eeff";
      }
    }
    g.globalAlpha = intro;

    // Shooting stars on a clear night.
    if (lm > 4) {
      SHOOTERS.forEach((t0, i) => {
        const k = (sec - t0) / 0.55;
        if (k < 0 || k > 1) return;
        const r = rng(40 + i);
        const sx = w.x + w.w * (0.15 + 0.5 * r());
        const sy = w.y + w.h * (0.08 + 0.25 * r());
        const len = w.w * 0.22;
        const hx = sx + len * k;
        const hyy = sy + len * 0.45 * k;
        const tx = hx - len * 0.35;
        const ty = hyy - len * 0.35 * 0.45;
        const gr = g.createLinearGradient(tx, ty, hx, hyy);
        gr.addColorStop(0, "rgba(255,255,255,0)");
        gr.addColorStop(1, alpha("#ffffff", 0.95 * (1 - k * 0.6)));
        g.strokeStyle = gr;
        g.lineWidth = 2.4 * u;
        g.lineCap = "round";
        g.beginPath();
        g.moveTo(tx, ty);
        g.lineTo(hx, hyy);
        g.stroke();
      });
    }

    // The planets that are up, with names once the time lapse settles.
    const showPl = new Set(planets.map((q) => q.name));
    for (const q of NAKED_EYE_PLANETS) {
      if (!showPl.has(q.name)) continue;
      const pos = planetPosition(q.name, when, pl.lat, pl.lon);
      const at = skyXY(pos.azimuth, pos.altitude, w, hy);
      if (!at.inView || sd < 0.3) continue;
      const fade = Math.min(1, (sd - 0.3) / 0.3);
      g.save();
      g.globalAlpha = intro * fade;
      const gl = g.createRadialGradient(at.x, at.y, 0, at.x, at.y, 22 * u);
      gl.addColorStop(0, alpha(q.color, 0.6));
      gl.addColorStop(1, alpha(q.color, 0));
      g.fillStyle = gl;
      g.fillRect(at.x - 22 * u, at.y - 22 * u, 44 * u, 44 * u);
      g.fillStyle = "#fff6e0";
      g.beginPath();
      g.arc(at.x, at.y, 4.2 * u, 0, Math.PI * 2);
      g.fill();
      const la = into(sec, lapseEnd - 0.6, 0.8);
      if (la > 0) {
        g.globalAlpha = intro * fade * la;
        g.font = `700 ${14 * u}px ${h.font.mono}`;
        g.letterSpacing = `${2 * u}px`;
        g.textAlign = "left";
        g.textBaseline = "alphabetic";
        g.lineJoin = "round";
        g.lineWidth = 4 * u;
        g.strokeStyle = "rgba(2,4,10,0.85)";
        g.strokeText(q.name.toUpperCase(), at.x + 12 * u, at.y - 10 * u);
        g.fillStyle = lift(q.color, 0.6);
        g.fillText(q.name.toUpperCase(), at.x + 12 * u, at.y - 10 * u);
        g.letterSpacing = "0px";
      }
      g.restore();
    }

    // The moon, in its true phase, at its true place.
    if (moonOn && mxy.inView) {
      const r = (h.portrait ? 30 : 26) * u;
      const fade = Math.min(1, (mp.altitude + 0.5) / 4);
      g.save();
      g.globalAlpha = intro * fade;
      const halo = g.createRadialGradient(
        mxy.x,
        mxy.y,
        r * 0.8,
        mxy.x,
        mxy.y,
        r * 5,
      );
      halo.addColorStop(0, alpha("#dfe8ff", 0.4 * (0.25 + 0.75 * mi.fraction)));
      halo.addColorStop(1, alpha("#dfe8ff", 0));
      g.fillStyle = halo;
      g.fillRect(mxy.x - r * 5, mxy.y - r * 5, r * 10, r * 10);
      g.fillStyle = "#171c30";
      g.beginPath();
      g.arc(mxy.x, mxy.y, r, 0, Math.PI * 2);
      g.fill();
      moonLit(g, mxy.x, mxy.y, r, mi.fraction, mi.waxing);
      g.fillStyle = "#f2efe2";
      g.shadowColor = "#dfe8ff";
      g.shadowBlur = 20 * u;
      g.fill();
      g.restore();
    }

    // Cloud the forecast brings, dark, lit a little by the moon.
    const cover = x.cloud / 100;
    const moonLight = moonOn
      ? mi.fraction * Math.min(1, (mp.altitude + 3) / 15)
      : 0;
    const clit = mix("#141a30", "#8d9bc6", moonLight * 0.8 + (1 - sd) * 0.5);
    const cshade = mix("#04060e", "#2a2f4a", (1 - sd) * 0.6);
    const nC = Math.round(cover * 9);
    const rc = rng(61);
    for (let i = 0; i < nC; i++) {
      const cx =
        w.x +
        (((rc() * 1.3 - 0.15) * w.w + sec * 6 * u * (0.5 + rc()) + i * 70 * u) %
          (w.w * 1.25)) -
        w.w * 0.1;
      cloud(
        g,
        cx,
        w.y + w.h * (0.18 + 0.55 * rc()),
        w.w * (0.3 + 0.3 * rc()),
        w.h * 0.11,
        clit,
        cshade,
        0.55 + 0.4 * cover,
        90 + i,
      );
    }
    if (cover > 0.8) {
      g.fillStyle = alpha("#05070f", 0.5 * (cover - 0.8) * 5);
      g.fillRect(w.x, w.y, w.w, hy - w.y);
    }

    // The ground.
    const gl = g.createLinearGradient(0, hy - w.h * 0.1, 0, hy);
    gl.addColorStop(0, alpha("#e8804e", 0));
    gl.addColorStop(1, alpha("#e8804e", 0.35 * (1 - sd) ** 2));
    g.fillStyle = gl;
    g.fillRect(w.x, hy - w.h * 0.1, w.w, w.h * 0.1);
    horizon(
      g,
      w.x - 4 * u,
      hy - w.h * 0.124,
      w.w + 8 * u,
      w.h * 0.2,
      "#04050a",
      13,
    );
    g.fillStyle = "#03040a";
    g.fillRect(w.x, hy + w.h * 0.06 - w.h * 0.02, w.w, w.h);
    g.restore();

    // The rim, and the clock.
    g.save();
    g.globalAlpha = intro;
    rr(g, w.x, w.y, w.w, w.h, 26 * u);
    g.lineWidth = 2.2 * u;
    g.strokeStyle = alpha(tone, 0.7);
    g.shadowColor = tone;
    g.shadowBlur = 18 * u;
    g.stroke();
    g.restore();
    {
      const a = into(sec, 0.6, 0.6);
      g.save();
      g.globalAlpha = a;
      g.font = `800 ${46 * u}px ${h.font.display}`;
      const t1 = clock(when, tz);
      const w1 = g.measureText(t1).width;
      g.font = `700 ${15 * u}px ${h.font.mono}`;
      g.letterSpacing = `${2.4 * u}px`;
      const lab = sec < lapseEnd ? "NIGHT TIME LAPSE" : "BEST VIEWING";
      const w2 = g.measureText(lab).width;
      const cw = Math.min(w.w - 44 * u, w1 + w2 + 90 * u);
      plate(h, w.x + 22 * u, w.y + w.h - 98 * u, cw, 74 * u, {
        panel,
        edge: tone,
        a: 0.86,
        r: 18,
      });
      g.letterSpacing = "0px";
      g.textBaseline = "alphabetic";
      g.textAlign = "left";
      g.font = `800 ${46 * u}px ${h.font.display}`;
      g.fillStyle = tone;
      g.fillText(t1, w.x + 44 * u, w.y + w.h - 46 * u);
      g.textAlign = "right";
      g.font = `700 ${15 * u}px ${h.font.mono}`;
      g.letterSpacing = `${2.4 * u}px`;
      g.fillStyle = alpha(h.ink, 0.8);
      g.fillText(lab, w.x + 22 * u + cw - 24 * u, w.y + w.h - 46 * u);
      g.letterSpacing = "0px";
      g.restore();
    }

    // ----- the card
    const c = L.card;
    const a0 = into(sec, 1.1, 0.7);
    const r = (h.portrait ? 96 : 80) * u;
    const cx = c.x + r + 14 * u;
    const cy = c.y + r + 12 * u;
    g.save();
    g.globalAlpha = a0;
    g.lineCap = "round";
    g.lineWidth = 20 * u;
    g.strokeStyle = alpha(h.ink, 0.12);
    g.beginPath();
    g.arc(cx, cy, r, -Math.PI / 2, Math.PI * 1.5);
    g.stroke();
    const fill = into(sec, 1.4, 3.2);
    g.strokeStyle = tone;
    g.shadowColor = tone;
    g.shadowBlur = 20 * u;
    g.beginPath();
    g.arc(
      cx,
      cy,
      r,
      -Math.PI / 2,
      -Math.PI / 2 + Math.PI * 2 * (score / 100) * fill,
    );
    g.stroke();
    g.shadowBlur = 0;
    g.textAlign = "center";
    g.textBaseline = "alphabetic";
    g.font = `800 ${r * 1.1}px ${h.font.display}`;
    g.fillStyle = h.ink;
    g.fillText(String(countUp(score, sec, 1.4, 3.2)), cx, cy + r * 0.3);
    tag(h, "OF 100", cx, cy + r * 0.7, { size: 14, align: "center", a: 0.6 });
    g.restore();

    const vx = cx + r + 36 * u;
    const va = into(sec, 4.2, 0.6);
    g.save();
    g.globalAlpha = va;
    g.translate(0, (1 - va) * 14 * u);
    g.textAlign = "left";
    g.textBaseline = "alphabetic";
    g.font = `800 ${(h.portrait ? 64 : 52) * u}px ${h.font.display}`;
    g.fillStyle = tone;
    g.shadowColor = tone;
    g.shadowBlur = 20 * u;
    g.fillText(band.label.toUpperCase(), vx, cy + 2 * u, c.x + c.w - vx);
    g.shadowBlur = 0;
    g.font = `500 ${(h.portrait ? 27 : 22) * u}px ${h.font.body}`;
    g.fillStyle = alpha(h.ink, 0.86);
    g.fillText(line, vx, cy + 42 * u, c.x + c.w - vx);
    g.restore();

    // The four meters.
    let y = cy + r + 56 * u;
    const step = (h.portrait ? 50 : 42) * u;
    meters.forEach(([label, val], i) => {
      const ma = into(sec, 4.8 + i * 0.3, 0.7);
      const bx = c.x + 250 * u;
      const bw = c.w - 250 * u - 80 * u;
      g.save();
      g.globalAlpha = ma;
      tag(h, label, c.x, y, { size: 15, a: 0.86 });
      rr(g, bx, y - 14 * u, bw, 12 * u, 6 * u);
      g.fillStyle = alpha(h.ink, 0.14);
      g.fill();
      rr(g, bx, y - 14 * u, Math.max(12 * u, bw * val * ma), 12 * u, 6 * u);
      g.fillStyle = mix("#6b7280", tone, Math.min(1, val * 1.2));
      g.fill();
      g.textAlign = "right";
      g.textBaseline = "alphabetic";
      g.font = `800 ${24 * u}px ${h.font.display}`;
      g.fillStyle = h.ink;
      g.fillText(`${Math.round(val * 100)}`, c.x + c.w, y);
      g.restore();
      y += step;
    });

    // The hours of the night, scored, with the best two marked and a marker for the lapse.
    y += 6 * u;
    const ch = (h.portrait ? 120 : 92) * u;
    const n = hours.length;
    const bwid = c.w / n;
    g.save();
    tag(h, "HOUR BY HOUR", c.x, y, { size: 14, a: 0.6 });
    const baseY = y + 18 * u + ch;
    hours.forEach((hr, i) => {
      const ba = into(sec, 5.4 + i * 0.07, 0.6);
      const hh = Math.max(4 * u, (hr.score / 100) * ch * ba);
      const inBest = hr.at.getTime() >= bestA && hr.at.getTime() < bestB;
      g.globalAlpha = (inBest ? 1 : 0.62) * Math.min(1, ba * 2);
      g.fillStyle = lift(bandOf(hr.score).color, 0.42);
      rr(g, c.x + i * bwid + bwid * 0.14, baseY - hh, bwid * 0.72, hh, 4 * u);
      g.fill();
    });
    g.globalAlpha = 1;
    // The best window.
    const ia = hours.findIndex((q) => q.at.getTime() >= bestA);
    const ib = hours.reduce((m, q, i) => (q.at.getTime() < bestB ? i : m), -1);
    if (ia >= 0 && ib >= ia) {
      const ba = into(sec, 6.8, 0.6);
      g.globalAlpha = ba;
      g.strokeStyle = tone;
      g.lineWidth = 3 * u;
      g.lineCap = "round";
      g.beginPath();
      g.moveTo(c.x + ia * bwid + 2 * u, baseY + 8 * u);
      g.lineTo(c.x + (ib + 1) * bwid - 2 * u, baseY + 8 * u);
      g.stroke();
      g.textAlign = "left";
      g.font = `700 ${14 * u}px ${h.font.mono}`;
      g.letterSpacing = `${2 * u}px`;
      g.fillStyle = tone;
      const bt = `BEST ${hourOf(bm.start, tz)} TO ${hourOf(bm.end, tz)}`;
      const tw = g.measureText(bt).width;
      const bxm = Math.min(
        c.x + c.w - tw,
        Math.max(c.x, c.x + ((ia + ib + 1) / 2) * bwid - tw / 2),
      );
      g.fillText(bt, bxm, baseY + 32 * u);
      g.letterSpacing = "0px";
      g.globalAlpha = 1;
    }
    // The lapse marker.
    if (sec < lapseEnd + 0.4) {
      const mxk =
        c.x + c.w * Math.min(1, Math.max(0, (T - chartA) / (chartB - chartA)));
      g.strokeStyle = alpha(h.ink, 0.8);
      g.lineWidth = 2 * u;
      g.beginPath();
      g.moveTo(mxk, baseY - ch - 4 * u);
      g.lineTo(mxk, baseY + 4 * u);
      g.stroke();
    }
    g.restore();
    y = baseY + 62 * u;

    // The planets and the moon.
    const rows: { dot: string; name: string; text: string }[] = planets.map(
      (q) => ({
        dot: q.color,
        name: q.name.toUpperCase(),
        text: `${Math.round(q.pos.altitude)}° up in the ${compassPoint(q.pos.azimuth)}`,
      }),
    );
    rows.push({
      dot: "#f2efe2",
      name: "MOON",
      text:
        mAtBest.altitude > 0
          ? `${Math.round(moonFrac * 100)}% lit, ${Math.round(mAtBest.altitude)}° up in the ${compassPoint(mAtBest.azimuth)}`
          : `${Math.round(moonFrac * 100)}% lit, below the horizon`,
    });
    const room = c.y + c.h - y;
    const rowH = Math.min(36 * u, room / Math.max(1, rows.length));
    if (rowH > 22 * u) {
      rows.forEach((rw, i) => {
        const ra = into(sec, 7.2 + i * 0.35, 0.7);
        const ry = y + i * rowH;
        g.save();
        g.globalAlpha = ra;
        g.translate((1 - ra) * 18 * u, 0);
        g.fillStyle = rw.dot;
        g.shadowColor = rw.dot;
        g.shadowBlur = 12 * u;
        g.beginPath();
        g.arc(c.x + 10 * u, ry - 6 * u, 6 * u, 0, Math.PI * 2);
        g.fill();
        g.shadowBlur = 0;
        tag(h, rw.name, c.x + 32 * u, ry, { size: 16, color: h.ink });
        g.textAlign = "left";
        g.textBaseline = "alphabetic";
        g.font = `500 ${(h.portrait ? 24 : 21) * u}px ${h.font.body}`;
        g.fillStyle = alpha(h.ink, 0.82);
        g.fillText(rw.text, c.x + 190 * u, ry, c.w - 190 * u);
        g.restore();
      });
    }
  };

  return <Hud draw={draw} />;
}
