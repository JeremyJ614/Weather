"use client";

import { useEffect, useMemo } from "react";
import { compassPoint, sunPosition } from "@/lib/sky/astro";
import { tvc } from "@/lib/tv/colors";
import { useColors, useScene } from "../core";
import { Empty, useDone, usePlace } from "./PlaceKit";
import { Hud, alpha, rr, type HudCtx } from "./video/clip";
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
import { cloud, horizon, mix, rng, streak } from "./video/skyart";
import { goldenStart, sunsetGlow, useSky } from "./video/skydata";

/**
 * Tonight's Sunset Score (Jay's Social Corner, upgrade list Z2 17): a time lapse of the sky the
 * forecast says is coming, running into the sunset, painted with the colors that score predicts
 * (a dull grey one or a blazing one) and the clouds the model puts overhead. The score counts up
 * beside it with the four things that make a sunset, and when to be outside and where to look.
 * The score is the Extras sunset engine's own factors at this place.
 */
export const SUNSET_SCORE_CLIP = 14;
const LAPSE_AT = 0.7;
const LAPSE_LEN = 8.4;

const clockOf = (d: Date, tz: string) =>
  new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    hour: "numeric",
    minute: "2-digit",
  }).format(d);

const verdict = (s: number) =>
  s >= 75
    ? ["GREAT", "Go outside for this one"]
    : s >= 55
      ? ["GOOD", "Worth stepping outside"]
      : s >= 30
        ? ["FAIR", "Soft color at best"]
        : ["DULL", "A plain one tonight"];

function layout(h: HudCtx): { sky: Box; card: Box } {
  const s = stageBox(h);
  const gap = 28 * h.u;
  if (h.portrait) {
    const sh = s.h * 0.5;
    return {
      sky: { x: s.x, y: s.y, w: s.w, h: sh },
      card: { x: s.x, y: s.y + sh + gap, w: s.w, h: s.h - sh - gap },
    };
  }
  const sw = s.w * 0.58;
  return {
    sky: { x: s.x, y: s.y, w: sw, h: s.h },
    card: { x: s.x + sw + 48 * h.u, y: s.y, w: s.w - sw - 48 * h.u, h: s.h },
  };
}

export default function SunsetScore() {
  const ctx = useScene();
  const colors = useColors();
  const pl = usePlace();
  const { hourly, tz, failed, ready } = useSky(pl.lat, pl.lon);
  const glow = useMemo(
    () => (hourly ? sunsetGlow(hourly, pl.lat, pl.lon, new Date()) : null),
    [hourly, pl.lat, pl.lon],
  );
  useDone(ready || failed);

  const info = useMemo(() => {
    if (!glow) return null;
    const az = sunPosition(glow.when, pl.lat, pl.lon).azimuth;
    const gold = goldenStart(glow.when, pl.lat, pl.lon);
    return { az, dir: compassPoint(az), gold };
  }, [glow, pl.lat, pl.lon]);

  useEffect(() => {
    if (!glow) return;
    const far = glow.when.getTime() - Date.now() > 14 * 3_600_000;
    ctx.title({
      kick: far ? "Tomorrow's sunset" : "Tonight's sunset",
      title: "Sunset|Score",
      sub: `${pl.label} · sunset ${clockOf(glow.when, tz)}`,
    });
    // ctx.title is stable for this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [glow, pl.label, tz]);

  if (!glow || !info)
    return ready || failed ? (
      <Empty
        title="No sunset forecast"
        text="The sky forecast for this place could not be read, or the sun does not set there."
      />
    ) : null;

  const panel = tvc(colors, "tv:vid:panel");
  const score = glow.score;
  const v = score / 100;
  const [word, line] = verdict(score);
  const f = glow.factors;
  const meters: [string, number][] = [
    ["CLOUDS TO LIGHT UP", Math.min(1, f.canvas)],
    ["LOW CLOUD CLEAR", Math.min(1, f.under)],
    ["CLEAR HORIZON", Math.min(1, f.horizon)],
    ["DRY AIR", Math.min(1, f.haze)],
  ];
  const tone = mix("#9aa3b2", "#ff7a2f", Math.min(1, v * 1.5));
  const hot = mix("#9aa3b2", "#ff3f7a", v);

  const draw = (h: HudCtx) => {
    const { g, u, sec } = h;
    const L = layout(h);
    const w = L.sky;
    const lead = Math.max(0, glow.when.getTime() - Date.now());
    const inTxt =
      lead < 90_000
        ? "NOW"
        : lead < 3_600_000
          ? `IN ${Math.round(lead / 60_000)} MIN`
          : `IN ${Math.floor(lead / 3_600_000)} H ${Math.round((lead % 3_600_000) / 60_000)} MIN`;

    const intro = into(sec, 0, 0.7);
    // 0 afternoon, 1 the last light: the lapse runs, then the sky holds and breathes.
    const p = span(sec, LAPSE_AT, LAPSE_LEN);
    const ep = p * p * (3 - 2 * p);
    const s = Math.min(1, Math.max(0, (ep - 0.25) / 0.6));
    const dusk = Math.min(1, Math.max(0, (ep - 0.86) / 0.14));
    const breathe =
      sec > LAPSE_AT + LAPSE_LEN
        ? 0.5 + 0.5 * Math.sin((sec - LAPSE_AT - LAPSE_LEN) * 1.8)
        : 0;

    stage(h, tone, "#06070c");

    // ----- the sky window
    g.save();
    g.globalAlpha = intro;
    rr(g, w.x, w.y, w.w, w.h, 26 * u);
    g.clip();
    const hy = w.y + w.h * 0.78;
    const day = ["#2f6fb8", "#6fa8e0", "#cfe3f4"];
    const top = mix("#2a3550", "#4a2aa8", v);
    const mid = mix("#7b8494", "#ff3f7a", v);
    const low = mix("#8d96a3", "#ff8a2a", Math.min(1, v * 1.6));
    const night = ["#0d1230", "#1a1a4a", mix("#2a2a44", "#ff6a3a", v * 0.7)];
    const zen = mix(mix(day[0], top, s), night[0], dusk);
    const md = mix(mix(day[1], mid, s), night[1], dusk * 0.8);
    const hz = mix(mix(day[2], low, s), night[2], dusk * 0.6);
    const sky = g.createLinearGradient(0, w.y, 0, hy);
    sky.addColorStop(0, zen);
    sky.addColorStop(0.55, md);
    sky.addColorStop(1, hz);
    g.fillStyle = sky;
    g.fillRect(w.x, w.y, w.w, w.h);

    // The sun: coming down the sky, flattening and reddening, then gone behind the hills.
    const alt = 15 - 19 * ep;
    const sx = w.x + w.w * (0.58 + 0.04 * ep);
    const sy = hy - (alt / 15) * w.h * 0.46;
    const sunRed = Math.min(1, Math.max(0, 1 - alt / 12));
    const core = mix("#fffbe6", mix("#ffb347", "#ff5a2a", v), sunRed);
    const halo = g.createRadialGradient(
      sx,
      sy,
      0,
      sx,
      sy,
      w.w * (0.34 + 0.16 * sunRed),
    );
    halo.addColorStop(0, alpha(core, 0.85));
    halo.addColorStop(
      0.25,
      alpha(mix("#ffd9a0", "#ff6a3a", sunRed), 0.35 * (0.4 + 0.6 * v)),
    );
    halo.addColorStop(1, alpha(core, 0));
    g.fillStyle = halo;
    g.fillRect(w.x, w.y, w.w, hy - w.y + 40 * u);
    g.save();
    g.shadowColor = core;
    g.shadowBlur = 40 * u;
    g.fillStyle = core;
    g.beginPath();
    g.ellipse(sx, sy, 40 * u, 40 * u * (1 - 0.18 * sunRed), 0, 0, Math.PI * 2);
    g.fill();
    g.restore();

    // The clouds the forecast puts overhead: high streaks hold the light longest.
    const x = glow.x;
    const drift = sec * 6 * u;
    const lit = mix("#f6f7fb", mix("#ffb067", "#ff5a8a", v), s);
    const hiLit = mix(
      "#f6f7fb",
      mix("#ff9a6a", "#ff3f9a", v),
      Math.min(1, s * 1.15),
    );
    const shade = mix("#8b95a8", "#3a2a52", s);
    const nHigh = x.high < 4 ? 0 : Math.round(2 + (x.high / 100) * 7);
    const nMid = x.mid < 4 ? 0 : Math.round(1 + (x.mid / 100) * 6);
    const nLow = x.low < 4 ? 0 : Math.round(1 + (x.low / 100) * 7);
    const rh = rng(11);
    for (let i = 0; i < nHigh; i++) {
      const cx =
        w.x +
        (((rh() * 1.3 - 0.15) * w.w + drift * 0.6 + i * 40 * u) % (w.w * 1.2)) -
        w.w * 0.1;
      streak(
        g,
        cx,
        w.y + w.h * (0.1 + 0.3 * rh()),
        w.w * (0.35 + 0.3 * rh()),
        w.h * 0.05,
        hiLit,
        0.55 + 0.4 * breathe * (i % 2),
        -0.1 + 0.2 * rh(),
      );
    }
    const rm = rng(23);
    for (let i = 0; i < nMid; i++) {
      const cx =
        w.x +
        (((rm() * 1.2 - 0.1) * w.w + drift + i * 70 * u) % (w.w * 1.2)) -
        w.w * 0.05;
      cloud(
        g,
        cx,
        w.y + w.h * (0.3 + 0.2 * rm()),
        w.w * (0.28 + 0.2 * rm()),
        w.h * 0.1,
        mix(lit, hiLit, 0.5),
        shade,
        0.9,
        31 + i,
      );
    }
    const rl = rng(37);
    for (let i = 0; i < nLow; i++) {
      const cx =
        w.x +
        (((rl() * 1.3 - 0.15) * w.w + drift * 1.3 + i * 55 * u) %
          (w.w * 1.25)) -
        w.w * 0.1;
      cloud(
        g,
        cx,
        hy - w.h * (0.02 + 0.1 * rl()),
        w.w * (0.32 + 0.25 * rl()),
        w.h * 0.1,
        mix(lit, "#3a2f44", 0.45),
        mix(shade, "#14111c", 0.5),
        0.95,
        71 + i,
      );
    }

    // The ground, and the glow along the horizon.
    const gl = g.createLinearGradient(0, hy - w.h * 0.12, 0, hy + 4 * u);
    gl.addColorStop(0, alpha(hz, 0));
    gl.addColorStop(1, alpha(hz, 0.45 * s));
    g.fillStyle = gl;
    g.fillRect(w.x, hy - w.h * 0.12, w.w, w.h * 0.12 + 4 * u);
    horizon(
      g,
      w.x - 4 * u,
      hy - w.h * 0.124,
      w.w + 8 * u,
      w.h * 0.2,
      mix("#090a10", "#1b0f16", s * v),
      5,
    );
    g.fillStyle = mix("#06070b", "#120a10", s * v);
    g.fillRect(w.x, hy + w.h * 0.06, w.w, w.h);
    g.restore();

    // The window's rim, and the sunset time over the sky.
    g.save();
    g.globalAlpha = intro;
    rr(g, w.x, w.y, w.w, w.h, 26 * u);
    g.lineWidth = 2.2 * u;
    g.strokeStyle = alpha(mix(tone, hot, 0.5), 0.75);
    g.shadowColor = tone;
    g.shadowBlur = 18 * u;
    g.stroke();
    g.restore();
    {
      const a = into(sec, 0.6, 0.6);
      g.save();
      g.globalAlpha = a;
      g.font = `800 ${46 * u}px ${h.font.display}`;
      const t1 = `${lead > 14 * 3_600_000 ? "TOMORROW" : "SUNSET"} ${clockOf(glow.when, tz)}`;
      const w1 = g.measureText(t1).width;
      g.font = `700 ${15 * u}px ${h.font.mono}`;
      g.letterSpacing = `${2.4 * u}px`;
      const w2 = g.measureText(inTxt).width;
      const cw = Math.min(w.w - 44 * u, w1 + w2 + 90 * u);
      plate(h, w.x + 22 * u, w.y + w.h - 98 * u, cw, 74 * u, {
        panel,
        edge: tone,
        a: 0.86,
        r: 18,
      });
      g.textBaseline = "alphabetic";
      g.textAlign = "left";
      g.letterSpacing = "0px";
      g.font = `800 ${46 * u}px ${h.font.display}`;
      g.fillStyle = tone;
      g.fillText(t1, w.x + 44 * u, w.y + w.h - 46 * u);
      g.textAlign = "right";
      g.font = `700 ${15 * u}px ${h.font.mono}`;
      g.letterSpacing = `${2.4 * u}px`;
      g.fillStyle = alpha(h.ink, 0.8);
      g.fillText(inTxt, w.x + 22 * u + cw - 24 * u, w.y + w.h - 46 * u);
      g.letterSpacing = "0px";
      g.restore();
    }

    // ----- the card: the score ring, the verdict, the four meters and where to look
    {
      const c = L.card;
      const a = into(sec, 1.1, 0.7);
      const big = h.portrait ? 150 : 124;
      const r = big * u;
      const cx = c.x + r + 14 * u;
      const cy = c.y + r + 12 * u;
      g.save();
      g.globalAlpha = a;
      // The ring.
      g.lineCap = "round";
      g.lineWidth = 22 * u;
      g.strokeStyle = alpha(h.ink, 0.12);
      g.beginPath();
      g.arc(cx, cy, r, -Math.PI / 2, Math.PI * 1.5);
      g.stroke();
      const fill = into(sec, 1.4, 3.2);
      g.strokeStyle = tone;
      g.shadowColor = tone;
      g.shadowBlur = 22 * u;
      g.beginPath();
      g.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * v * fill);
      g.stroke();
      g.shadowBlur = 0;
      g.textAlign = "center";
      g.textBaseline = "alphabetic";
      g.font = `800 ${r * 1.15}px ${h.font.display}`;
      g.fillStyle = h.ink;
      g.fillText(String(countUp(score, sec, 1.4, 3.2)), cx, cy + r * 0.32);
      tag(h, "OF 100", cx, cy + r * 0.72, {
        size: 15,
        align: "center",
        a: 0.6,
      });
      g.restore();

      // The verdict beside it.
      const vx = cx + r + 40 * u;
      const va = into(sec, 4.3, 0.6);
      g.save();
      g.globalAlpha = va;
      g.translate(0, (1 - va) * 16 * u);
      g.textAlign = "left";
      g.textBaseline = "alphabetic";
      g.font = `800 ${(h.portrait ? 96 : 76) * u}px ${h.font.display}`;
      g.fillStyle = tone;
      g.shadowColor = tone;
      g.shadowBlur = 22 * u;
      g.fillText(word, vx, cy + 6 * u);
      g.shadowBlur = 0;
      g.font = `500 ${(h.portrait ? 30 : 25) * u}px ${h.font.body}`;
      g.fillStyle = alpha(h.ink, 0.86);
      g.fillText(line, vx, cy + 52 * u, c.x + c.w - vx);
      g.restore();

      // The four meters.
      let y = cy + r + 64 * u;
      meters.forEach(([label, val], i) => {
        const ma = into(sec, 5 + i * 0.35, 0.7);
        const bw = c.w - 250 * u - 80 * u;
        g.save();
        g.globalAlpha = ma;
        tag(h, label, c.x, y, { size: 15, a: 0.86 });
        const bx = c.x + 250 * u;
        rr(g, bx, y - 14 * u, bw, 12 * u, 6 * u);
        g.fillStyle = alpha(h.ink, 0.14);
        g.fill();
        rr(g, bx, y - 14 * u, Math.max(12 * u, bw * val * ma), 12 * u, 6 * u);
        g.fillStyle = mix(mix("#6b7280", "#ff7a2f", val), hot, val * 0.4);
        g.fill();
        g.textAlign = "right";
        g.font = `800 ${26 * u}px ${h.font.display}`;
        g.fillStyle = h.ink;
        g.fillText(`${Math.round(val * 100)}`, c.x + c.w, y);
        g.restore();
        y += 52 * u;
      });

      // Where to look and when to be there.
      const ta = into(sec, 7, 0.7);
      g.save();
      g.globalAlpha = ta;
      const ph = Math.min(
        c.y + c.h - y - 6 * u,
        h.portrait ? 150 * u : 130 * u,
      );
      if (ph > 70 * u) {
        const py = c.y + c.h - ph;
        plate(h, c.x, py, c.w, ph, { panel, edge: tone, a: 0.9, glow: true });
        g.textBaseline = "alphabetic";
        g.textAlign = "left";
        g.font = `800 ${(h.portrait ? 40 : 34) * u}px ${h.font.display}`;
        g.fillStyle = h.ink;
        g.fillText(
          `LOOK ${info.dir} · ${Math.round(info.az)}°`,
          c.x + 26 * u,
          py + ph * 0.42,
        );
        g.font = `500 ${(h.portrait ? 25 : 21) * u}px ${h.font.body}`;
        g.fillStyle = alpha(h.ink, 0.82);
        const early = clockOf(new Date(glow.when.getTime() - 25 * 60_000), tz);
        g.fillText(
          `Be out by ${early}${info.gold ? ` · golden hour from ${clockOf(info.gold, tz)}` : ""}`,
          c.x + 26 * u,
          py + ph * 0.74,
          c.w - 50 * u,
        );
      }
      g.restore();
    }
  };

  return <Hud draw={draw} />;
}
