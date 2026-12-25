"use client";

import { useEffect, useMemo, useState } from "react";
import { CARDS, draws, weekOf, type CardId, type Day } from "@/lib/tv/tarot";
import { tvc } from "@/lib/tv/colors";
import { weatherAt } from "@/lib/weather/here";
import { useColors, useScene } from "../../core";
import { usePlace } from "../PlaceKit";
import { alpha } from "../video/clip";
import {
  GOLD,
  face,
  fit,
  foil,
  glow,
  grain,
  lay,
  line,
  mixHex,
  out,
  rnd,
  say,
  setIn,
  shade,
  soft,
  tagline,
  vignette,
  type Box,
  type G,
  type P,
} from "./kit";
import { Poster } from "./Poster";
import { SKY, gem, paintArt } from "./tarotArt";

const TAU = Math.PI * 2;
/** The gold frame every card shares, back and front. */
function frame(q: G, b: Box, px: number) {
  const u = b.w / 620;
  q.save();
  q.shadowColor = "rgba(0,0,0,.9)";
  q.shadowBlur = 60 * px;
  q.shadowOffsetY = 26 * px;
  q.beginPath();
  q.roundRect(b.x, b.y, b.w, b.h, 30 * u);
  q.fillStyle = "#0a0d1c";
  q.fill();
  q.restore();
  const f = q.createLinearGradient(b.x, b.y, b.x + b.w, b.y + b.h);
  f.addColorStop(0, "#fff0c2");
  f.addColorStop(0.3, "#d9a94f");
  f.addColorStop(0.5, "#8f6120");
  f.addColorStop(0.7, "#e9bf66");
  f.addColorStop(1, "#fff0c2");
  q.strokeStyle = f;
  q.fillStyle = f;
  for (const [i, w, r] of [
    [7, 9, 25],
    [21, 2.4, 17],
    [28, 5, 13],
  ]) {
    q.lineWidth = w * u;
    q.beginPath();
    q.roundRect(
      b.x + i * u,
      b.y + i * u,
      b.w - i * 2 * u,
      b.h - i * 2 * u,
      r * u,
    );
    q.stroke();
  }
}

function backOf(q: G, b: Box, px: number) {
  frame(q, b, px);
  const u = b.w / 620;
  const w = {
    x: b.x + 38 * u,
    y: b.y + 38 * u,
    w: b.w - 76 * u,
    h: b.h - 76 * u,
  };
  q.save();
  q.beginPath();
  q.roundRect(w.x, w.y, w.w, w.h, 8 * u);
  q.clip();
  const f = q.createRadialGradient(
    b.x + b.w / 2,
    b.y + b.h / 2,
    20,
    b.x + b.w / 2,
    b.y + b.h / 2,
    b.h * 0.6,
  );
  f.addColorStop(0, "#26307a");
  f.addColorStop(1, "#0b1030");
  q.fillStyle = f;
  q.fillRect(w.x, w.y, w.w, w.h);
  const s = 54 * u;
  q.strokeStyle = "rgba(233,191,102,.42)";
  q.lineWidth = 1.5 * u;
  for (let y = w.y - s, j = 0; y < w.y + w.h + s; y += s, j++)
    for (let x = w.x - s + (j % 2) * s; x < w.x + w.w + s; x += s * 2) {
      q.beginPath();
      q.arc(x, y, s, 0, TAU);
      q.stroke();
      gem(q, x, y, s * 0.24, 8, 0.36);
    }
  const cx = b.x + b.w / 2;
  const cy = b.y + b.h / 2;
  q.fillStyle = "#0d1238";
  q.beginPath();
  q.arc(cx, cy, 176 * u, 0, TAU);
  q.fill();
  q.strokeStyle = "#e9bf66";
  for (const [r, l] of [
    [176, 7],
    [160, 2],
  ]) {
    q.lineWidth = l * u;
    q.beginPath();
    q.arc(cx, cy, r * u, 0, TAU);
    q.stroke();
  }
  gem(q, cx, cy, 150 * u, 8, 0.24);
  q.restore();
}

function frontOf(q: G, b: Box, p: P, id: CardId, days: Day[]) {
  frame(q, b, p.px);
  const u = b.w / 620;
  const w = {
    x: b.x + 46 * u,
    y: b.y + 92 * u,
    w: b.w - 92 * u,
    h: b.h - 92 * u - 246 * u,
  };
  paintArt(q, id, w, days, face(p, 700, "roman"));
  grain(
    q,
    { x: b.x + 30 * u, y: b.y + 30 * u, w: b.w - 60 * u, h: b.h - 60 * u },
    0.24,
    { sx: 1.3 },
  );
  const f = q.createLinearGradient(b.x, 0, b.x + b.w, 0);
  f.addColorStop(0, "#d9a94f");
  f.addColorStop(0.5, "#fff0c2");
  f.addColorStop(1, "#d9a94f");
  q.strokeStyle = f;
  q.lineWidth = 3.4 * u;
  q.strokeRect(w.x, w.y, w.w, w.h);
  q.lineWidth = 1.3 * u;
  q.strokeRect(w.x + 7 * u, w.y + 7 * u, w.w - 14 * u, w.h - 14 * u);
  // Quarter suns in the picture's corners.
  for (const [ex, ey] of [
    [0, 0],
    [1, 0],
    [0, 1],
    [1, 1],
  ]) {
    const x = w.x + ex * w.w;
    const y = w.y + ey * w.h;
    q.save();
    q.beginPath();
    q.rect(w.x, w.y, w.w, w.h);
    q.clip();
    q.fillStyle = SKY[id][2];
    q.beginPath();
    q.arc(x, y, 46 * u, 0, TAU);
    q.fill();
    q.lineWidth = 2.6 * u;
    q.stroke();
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * TAU;
      q.lineWidth = 1.7 * u;
      q.beginPath();
      q.moveTo(x + Math.cos(a) * 17 * u, y + Math.sin(a) * 17 * u);
      q.lineTo(x + Math.cos(a) * 39 * u, y + Math.sin(a) * 39 * u);
      q.stroke();
    }
    q.restore();
  }
  const c = CARDS[id];
  const cx = b.x + b.w / 2;
  say(
    p,
    c.no,
    cx,
    b.y + 78 * u,
    { size: 42 * u, kind: "roman", weight: 700, align: "center", color: f },
    q,
  );
  for (const k of [-1, 1]) {
    gem(q, cx + k * 118 * u, b.y + 64 * u, 12 * u, 8, 0.36);
    q.lineWidth = 2 * u;
    q.beginPath();
    q.moveTo(cx + k * 142 * u, b.y + 64 * u);
    q.lineTo(cx + k * 246 * u, b.y + 64 * u);
    q.stroke();
  }
  // The week, a coin for each day.
  const y = w.y + w.h + 54 * u;
  const step = (w.w + 6 * u) / days.length;
  const hot = Math.max(...days.map((d) => d.hi));
  days.forEach((d, i) => {
    const x = w.x - 3 * u + step * (i + 0.5);
    const top = d.hi === hot;
    const g = q.createRadialGradient(x - 10 * u, y - 12 * u, 4, x, y, 36 * u);
    g.addColorStop(0, top ? "#fff6d8" : "#29305c");
    g.addColorStop(1, top ? "#c58c36" : "#10142e");
    q.fillStyle = g;
    q.beginPath();
    q.arc(x, y, 33 * u, 0, TAU);
    q.fill();
    q.lineWidth = 2.6 * u;
    q.stroke();
    say(
      p,
      `${d.hi}°`,
      x + 3 * u,
      y + 11 * u,
      {
        size: 28 * u,
        kind: "roman",
        align: "center",
        color: top ? "#2c1a04" : "#ffe9b4",
      },
      q,
    );
    say(
      p,
      d.d.toUpperCase(),
      x,
      y + 56 * u,
      {
        size: 19 * u,
        kind: "roman",
        align: "center",
        color: "#e9bf66",
        track: 1.5,
      },
      q,
    );
  });
  const name = c.name.toUpperCase();
  const ns = fit(q, name, face(p, 700, "roman"), w.w - 40 * u, 58 * u);
  const ny = b.y + b.h - 58 * u;
  say(
    p,
    name,
    cx,
    ny,
    { size: ns, kind: "roman", align: "center", color: foil(q, ny, ns, GOLD) },
    q,
  );
}

/**
 * The Weather Tarot (upgrade 12.2, zzw9:24): the card a place's real week draws. It turns over from
 * a pattern of stars to gold line art, with the seven highs set in as coins and a reading that uses
 * the week's own numbers.
 */
export default function TarotPoster() {
  const ctx = useScene();
  const colors = useColors();
  const place = usePlace();
  const [got, setGot] = useState<{
    key: string;
    days: Day[];
    name: string;
  } | null>(null);
  const [bad, setBad] = useState("");
  const key = `${place.lat},${place.lon}`;
  useEffect(() => {
    const stop = new AbortController();
    weatherAt(place.lat, place.lon, stop.signal)
      .then((w) =>
        setGot({
          key,
          days: weekOf(w.daily, w.place.timeZone),
          name: place.label || w.place.label,
        }),
      )
      .catch(() => !stop.signal.aborted && setBad(key));
    return () => stop.abort();
  }, [place.lat, place.lon, place.label, key]);
  const nth = Math.min(3, Math.max(1, Number(ctx.opt.nth) || 1));
  const card = useMemo(() => {
    if (!got || got.key !== key || !got.days.length) return null;
    const all = draws(got.days);
    return all[Math.min(nth, all.length) - 1] ?? null;
  }, [got, key, nth]);
  const gold = tvc(colors, "tv:gold");
  const where = got?.name.replace(/, [A-Z]{2}$/, "") ?? "";
  const kick = "The week’s card";

  const draw = (p: P) => {
    if (!card || !got) return;
    const { g, W, H, t, wide, tall } = p;
    const story = H / W > 1.5;
    const [sky] = SKY[card.id];
    const h = wide ? H - 128 : story ? 1400 : tall ? H - 306 : H - 270;
    const w = h * 0.63;
    const top = wide ? 64 : story ? 200 : tall ? 116 : 100;
    const b: Box = { x: wide ? W - w - 150 : (W - w) / 2, y: top, w, h };
    const cx = b.x + b.w / 2;
    const cy = b.y + b.h / 2;
    lay(p, "bg", card.id, (q) => {
      // Dark velvet under a candle.
      shade(q, { x: 0, y: 0, w: W, h: H }, [
        [0, mixHex(sky, "#05060e", 0.66)],
        [0.6, mixHex(sky, "#04050c", 0.82)],
        [1, "#030409"],
      ]);
      grain(q, { x: 0, y: 0, w: W, h: H }, 0.6, { sx: 1.8 });
      grain(q, { x: 0, y: 0, w: W, h: H }, 0.35, { sx: 26, sy: 5 });
      glow(q, cx, cy, h * 0.95, mixHex(sky, "#ffffff", 0.2), 0.5);
      glow(q, cx, cy, h * 0.7, "#ffcf7a", 0.2);
      vignette(q, W, H, 0.7);
    });
    const FLIP = 1.15;
    const rise = out(t, 0, 0.8);
    const k = soft(t, FLIP, 0.75);
    const turn = Math.cos(k * Math.PI);
    const front = k > 0.5;
    const bob = Math.sin(t * 1.1) * 4 * k;
    // Light bursts from behind as it turns.
    const burst = Math.max(0, 1 - Math.abs(line(t, FLIP, 1.3) * 2 - 0.8));
    if (burst > 0 && t > FLIP) {
      g.save();
      g.globalCompositeOperation = "lighter";
      g.translate(cx, cy);
      g.rotate(t * 0.2);
      for (let i = 0; i < 18; i++) {
        g.rotate(TAU / 18);
        const q = g.createLinearGradient(0, 0, h * 0.95, 0);
        q.addColorStop(0, alpha("#ffdc92", 0.42 * burst));
        q.addColorStop(1, alpha("#ffdc92", 0));
        g.fillStyle = q;
        g.beginPath();
        g.moveTo(0, -5);
        g.lineTo(h * 0.95, -44);
        g.lineTo(h * 0.95, 44);
        g.lineTo(0, 5);
        g.fill();
      }
      g.restore();
    }
    const box = { x: b.x - 90, y: b.y - 90, w: b.w + 180, h: b.h + 190 };
    g.save();
    g.translate(cx, cy + (1 - rise) * H * 0.6 + bob);
    g.rotate((1 - rise) * -0.16);
    const lift = 1 + Math.sin(k * Math.PI) * 0.07;
    g.scale(Math.max(0.012, Math.abs(turn)) * lift, lift);
    g.translate(-cx, -cy);
    if (front)
      lay(
        p,
        "front",
        `${card.id}${got.key}${got.days.map((d) => d.hi)}`,
        (q) => frontOf(q, b, p, card.id, got.days),
        { box },
      );
    else lay(p, "back", "", (q) => backOf(q, b, p.px), { box });
    // Gold leaf catches the light.
    const pass = front ? ((t - FLIP - 0.6) % 5) / 1.5 : -1;
    if (pass > 0 && pass < 1) {
      const x = b.x - 260 + (b.w + 520) * pass;
      g.beginPath();
      g.roundRect(b.x, b.y, b.w, b.h, 28);
      g.clip();
      g.globalCompositeOperation = "overlay";
      const q = g.createLinearGradient(x - 130, b.y, x + 130, b.y + 120);
      q.addColorStop(0, "rgba(255,240,200,0)");
      q.addColorStop(0.5, "rgba(255,244,214,.8)");
      q.addColorStop(1, "rgba(255,240,200,0)");
      g.fillStyle = q;
      g.fillRect(b.x, b.y, b.w, b.h);
    }
    g.restore();
    // Gold dust in the air.
    const r = rnd(33);
    g.save();
    g.globalCompositeOperation = "lighter";
    for (let i = 0; i < 38; i++) {
      const x = r() * W + Math.sin(t * 0.5 + i) * 18;
      const y = (r() * H + H - ((t * (9 + r() * 20)) % H)) % H;
      g.globalAlpha =
        (0.2 + 0.6 * r()) * (0.5 + 0.5 * Math.sin(t * (1 + r() * 2) + i));
      g.fillStyle = "#ffdf9c";
      g.beginPath();
      g.arc(x, y, 1.2 + r() * 2.6, 0, 7);
      g.fill();
    }
    g.restore();

    const e = out(t, FLIP + 0.7, 0.6);
    const a = soft(t, 0.2, 0.6);
    if (wide) {
      const M = 90;
      const hw = b.x - M - 90;
      tagline(p, kick, M, 150, { color: gold, a });
      say(p, where, M, 214, {
        size: fit(g, where, face(p, 700), hw, 58),
        weight: 700,
        a,
      });
      const nm = CARDS[card.id].name.toUpperCase();
      const n = setIn(
        g,
        nm,
        face(p, 700, "roman"),
        { w: hw, h: 330 },
        { max: 150, min: 50, lead: 1.05 },
      );
      g.save();
      g.globalAlpha = e;
      n.lines.forEach((l, i) => {
        const y = 330 + (i + 0.75) * n.lead;
        say(p, l, M, y, {
          size: n.size,
          kind: "roman",
          color: foil(g, y, n.size, GOLD),
        });
      });
      const y = 330 + n.lines.length * n.lead + 70;
      const tx = setIn(
        g,
        card.text,
        face(p, 700, "serif"),
        { w: hw, h: H - y - 170 },
        { max: 58, min: 30, lead: 1.24 },
      );
      tx.lines.forEach((l, i) =>
        say(p, l, M, y + (i + 0.8) * tx.lead, {
          size: tx.size,
          kind: "serif",
          weight: 700,
        }),
      );
      g.restore();
      return;
    }
    const head = `${kick} for ${where}`.toUpperCase();
    tagline(p, head, W / 2, top - 40, {
      align: "center",
      color: gold,
      a,
      size: fit(
        g,
        head,
        face(p, 700, "mono"),
        (W - 128) * 0.82,
        story ? 32 : 27,
      ),
    });
    const y = b.y + b.h + (story ? 74 : 30);
    const tx = setIn(
      g,
      card.text,
      face(p, 700, "serif"),
      { w: W - (story ? 128 : 150), h: H - y - (story ? 130 : 56) },
      { max: story ? 60 : 44, min: 26, lead: 1.2 },
    );
    g.save();
    g.globalAlpha = e;
    tx.lines.forEach((l, i) =>
      say(p, l, W / 2, y + (i + 0.8) * tx.lead + (1 - e) * 24, {
        size: tx.size,
        kind: "serif",
        weight: 700,
        align: "center",
        glow: "rgba(0,0,0,.8)",
        blur: 10,
      }),
    );
    g.restore();
  };

  return (
    <Poster
      ready={!!card}
      draw={draw}
      settle={2.9}
      words={
        card && got
          ? {
              kick: `${kick} for ${where}`,
              title: CARDS[card.id].name,
              sub: card.text,
              lines: got.days.map(
                (d) =>
                  `${d.name}: high ${d.hi}°${d.lo != null ? `, low ${d.lo}°` : ""}`,
              ),
            }
          : null
      }
      empty={
        (bad === key && !card) || (got?.key === key && !card) ? (
          <>
            <b>The forecast isn’t answering</b>
            <span>
              Pick a place in the United States, or try again in a minute.
            </span>
          </>
        ) : undefined
      }
    />
  );
}
