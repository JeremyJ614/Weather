"use client";

import { useEffect, useMemo, useState } from "react";
import { tvc } from "@/lib/tv/colors";
import { feed, useColors, useFeed, useScene } from "../../core";
import { tileUrl } from "@/features/replay/radar/source";
import { ringsOf, type Geo } from "../video/kit";
import type { AreaData } from "../video/area";
import { alpha } from "../video/clip";
import {
  GOLD,
  face,
  fit,
  glow,
  grain,
  heading,
  lay,
  line,
  mixHex,
  out,
  say,
  shade,
  soft,
  tagline,
  vignette,
  type Box,
  type G,
  type P,
} from "./kit";
import { Poster } from "./Poster";

/** The cities compared: their airport stations have hourly readings going back decades. */
const CITIES: [string, string, number, number, 0 | 1][] = [
  ["SEA", "Seattle", 47.45, -122.31, 1],
  ["SFO", "San Francisco", 37.62, -122.37, 0],
  ["LAX", "Los Angeles", 33.94, -118.41, 1],
  ["PHX", "Phoenix", 33.43, -112.01, 1],
  ["SLC", "Salt Lake City", 40.79, -111.98, 1],
  ["BIL", "Billings", 45.81, -108.54, 1],
  ["DEN", "Denver", 39.86, -104.67, 1],
  ["DFW", "Dallas", 32.9, -97.04, 1],
  ["MSP", "Minneapolis", 44.88, -93.22, 1],
  ["MCI", "Kansas City", 39.3, -94.71, 1],
  ["MSY", "New Orleans", 29.99, -90.26, 1],
  ["ORD", "Chicago", 41.98, -87.9, 1],
  ["ATL", "Atlanta", 33.64, -84.43, 1],
  ["MIA", "Miami", 25.79, -80.29, 1],
  ["DCA", "Washington, DC", 38.85, -77.04, 0],
  ["LGA", "New York City", 40.78, -73.87, 1],
  ["BOS", "Boston", 42.36, -71.01, 0],
];
const Z = 5;
const TX = 4;
const TY = 10;
const COLS = 7;
const ROWS = 4;
const SIZE = 256 * 2 ** Z;
const merc = (lon: number, lat: number): [number, number] => [
  ((lon + 180) / 360) * SIZE - TX * 256,
  (0.5 -
    Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / (2 * Math.PI)) *
    SIZE -
    TY * 256,
];
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The whole country's radar at one moment, six tiles at a time (the archive's own limit is eight). */
async function radarAt(sec: number): Promise<HTMLCanvasElement | null> {
  const cv = document.createElement("canvas");
  cv.width = COLS * 256;
  cv.height = ROWS * 256;
  const g = cv.getContext("2d")!;
  const jobs = Array.from({ length: COLS * ROWS }, (_, i) => [
    i % COLS,
    Math.floor(i / COLS),
  ]);
  let got = 0;
  const one = async () => {
    for (let j = jobs.shift(); j; j = jobs.shift()) {
      const [x, y] = j;
      for (let n = 0; n < 2; n++) {
        const im = new Image();
        im.crossOrigin = "anonymous";
        im.src = tileUrl(sec, Z, TX + x, TY + y);
        try {
          await im.decode();
          g.drawImage(im, x * 256, y * 256);
          got++;
          break;
        } catch {
          await sleep(400);
        }
      }
    }
  };
  await Promise.all([one(), one(), one(), one(), one(), one()]);
  return got > jobs.length + (COLS * ROWS) / 2 ? cv : null;
}

/** The reading closest to the hour a year ago, from the airport archive. */
async function tempsThen(sec: number): Promise<Record<string, number>> {
  const t = (d: number) => {
    const x = new Date((sec + d) * 1000);
    return [
      x.getUTCFullYear(),
      x.getUTCMonth() + 1,
      x.getUTCDate(),
      x.getUTCHours(),
      x.getUTCMinutes(),
    ];
  };
  const q = new URLSearchParams();
  for (const c of CITIES) q.append("station", c[0]);
  ([1, 2] as const).forEach((n) => {
    const v = t(n === 1 ? -4000 : 2400);
    ["year", "month", "day", "hour", "minute"].forEach((k, i) =>
      q.set(`${k}${n}`, String(v[i])),
    );
  });
  for (const [k, v] of Object.entries({
    data: "tmpf",
    tz: "Etc/UTC",
    format: "onlycomma",
    latlon: "no",
    missing: "M",
    trace: "T",
    direct: "no",
    report_type: "3",
  }))
    q.set(k, v);
  for (let n = 0; n < 3; n++) {
    const r = await fetch(
      `https://mesonet.agron.iastate.edu/cgi-bin/request/asos.py?${q}`,
    ).catch(() => null);
    if (r?.ok) {
      const best: Record<string, [number, number]> = {};
      for (const l of (await r.text()).split("\n").slice(1)) {
        const [id, at, f] = l.split(",");
        const v = parseFloat(f);
        if (!id || !Number.isFinite(v)) continue;
        const off = Math.abs(
          Date.parse(`${at.replace(" ", "T")}Z`) / 1000 - sec,
        );
        if (!best[id] || off < best[id][0]) best[id] = [off, v];
      }
      return Object.fromEntries(
        Object.entries(best).map(([k, v]) => [k, Math.round(v[1])]),
      );
    }
    // The archive answers one question at a time.
    await sleep(1600 * (n + 1));
  }
  return {};
}
async function tempsNow(): Promise<Record<string, number>> {
  const all = await Promise.all(
    CITIES.map(async ([id]) => {
      const r = await feed<{
        features: {
          properties: {
            temperature: { value: number | null };
            timestamp: string;
          };
        }[];
      }>(
        `https://api.weather.gov/stations/K${id}/observations?limit=4`,
        600_000,
      ).catch(() => null);
      const hit = r?.features.find(
        (f) => f.properties.temperature.value != null,
      );
      return [
        id,
        hit
          ? Math.round((hit.properties.temperature.value! * 9) / 5 + 32)
          : null,
      ] as const;
    }),
  );
  return Object.fromEntries(
    all.filter((x): x is [string, number] => x[1] != null),
  );
}

type Look = {
  now: number;
  then: number;
  a: HTMLCanvasElement | null;
  b: HTMLCanvasElement | null;
  was: Record<string, number>;
  is: Record<string, number>;
};
/** The archive's newest full scan is about ten minutes old. */
const scanNow = () => Math.floor((Date.now() / 1000 - 660) / 300) * 300;

/**
 * This Day Last Year (upgrade 12.2, zzw9:7): two windows on the same hour, a year apart. Real radar
 * in both, the same cities' real temperatures, and who changed the most.
 */
export default function LastYearPoster() {
  const ctx = useScene();
  const colors = useColors();
  const { data: us } = useFeed<AreaData>("/api/maps/conus", 86_400_000);
  const back = Math.min(10, Math.max(1, Number(ctx.opt.back) || 1));
  const [look, setLook] = useState<Look | null>(null);
  const [bad, setBad] = useState(false);
  useEffect(() => {
    let on = true;
    const now = scanNow();
    const d = new Date(now * 1000);
    d.setUTCFullYear(d.getUTCFullYear() - back);
    const then = Math.floor(d.getTime() / 1000);
    void Promise.all([
      radarAt(then),
      radarAt(now),
      tempsThen(then),
      tempsNow(),
    ]).then(([a, b, was, is]) => {
      if (!on) return;
      if (!a && !b) setBad(true);
      else setLook({ now, then, a, b, was, is });
    });
    return () => {
      on = false;
    };
  }, [back]);

  const hot = tvc(colors, "tv:pst:below");
  const cold = tvc(colors, "tv:pst:above");
  const gold = tvc(colors, "tv:gold");
  const facts = useMemo(() => {
    if (!look) return null;
    const both = CITIES.filter(
      ([id]) => look.was[id] != null && look.is[id] != null,
    ).map(([id, name]) => ({
      id,
      name,
      was: look.was[id],
      is: look.is[id],
      by: look.is[id] - look.was[id],
    }));
    const top = [...both]
      .sort((x, y) => Math.abs(y.by) - Math.abs(x.by))
      .slice(0, 3);
    const mean = both.length
      ? both.reduce((s, c) => s + c.by, 0) / both.length
      : 0;
    return { both, top, mean };
  }, [look]);
  const date = look
    ? new Date(look.now * 1000).toLocaleDateString("en-US", {
        month: "long",
        day: "numeric",
        timeZone: "America/New_York",
      })
    : "";
  const hour = look
    ? new Date(look.now * 1000).toLocaleTimeString("en-US", {
        hour: "numeric",
        minute: "2-digit",
        timeZone: "America/New_York",
      })
    : "";
  const ago = back === 1 ? "a year ago" : `${back} years ago`;
  const swing = facts?.both.length
    ? Math.abs(facts.mean) < 0.75
      ? `The big cities average the same as ${ago}`
      : `The big cities run ${Math.abs(Math.round(facts.mean))}° ${facts.mean > 0 ? "warmer" : "colder"} than ${ago}`
    : `The same hour, ${ago}`;

  const draw = (p: P) => {
    if (!look || !us || !facts) return;
    const { g, W, H, t, wide, tall } = p;
    const M = 64;
    const story = H / W > 1.5;
    lay(p, "bg", "", (q) => {
      shade(q, { x: 0, y: 0, w: W, h: H }, [
        [0, "#111629"],
        [0.5, "#080b17"],
        [1, "#030409"],
      ]);
      glow(q, W * 0.2, H * 0.3, W * 0.8, "#6b4a1f", 0.36);
      glow(q, W * 0.85, H * 0.75, W * 0.8, "#1f4f8b", 0.4);
      grain(q, { x: 0, y: 0, w: W, h: H }, 0.36, { sx: 1.6 });
      vignette(q, W, H, 0.5);
    });
    const y0 = heading(p, {
      kick: `${date} · ${hour} Eastern`,
      lines: [
        back === 1 ? "THIS DAY, LAST YEAR" : `THIS DAY, ${back} YEARS AGO`,
      ],
      x: M,
      y: 92,
      w: wide ? W * 0.62 : W - M * 2,
      max: wide ? 130 : 170,
      accent: gold,
      last: GOLD,
    });
    const foot = wide ? 236 : story ? 420 : tall ? 292 : 250;
    const top = y0 + (wide ? 44 : 36);
    const gap = wide ? 32 : 22;
    const boxes: Box[] = wide
      ? [0, 1].map((i) => ({
          x: M + i * ((W - M * 2 - gap) / 2 + gap),
          y: top,
          w: (W - M * 2 - gap) / 2,
          h: H - top - foot,
        }))
      : [0, 1].map((i) => ({
          x: M,
          y: top + i * ((H - top - foot - gap) / 2 + gap),
          w: W - M * 2,
          h: (H - top - foot - gap) / 2,
        }));

    const [ax, ay] = merc(-125.6, 49.9);
    const [bx, by] = merc(-66, 24.2);
    boxes.forEach((b, i) => {
      const e = out(t, 0.35 + i * 0.75, 0.7);
      if (e <= 0) return;
      const tone = i ? cold : gold;
      const z = Math.min((b.w - 16) / (bx - ax), (b.h - 16) / (by - ay));
      const ox = b.x + (b.w - (bx - ax) * z) / 2 - ax * z;
      const oy = b.y + (b.h - (by - ay) * z) / 2 - ay * z;
      const big = { x: b.x - 40, y: b.y - 40, w: b.w + 80, h: b.h + 90 };
      const slide = (1 - e) * (i ? 1 : -1) * 120;
      const lands = (q: G) => {
        q.beginPath();
        for (const f of us.states.features)
          for (const r of ringsOf(f.geometry as Geo)) {
            r.forEach(([lon, lat], k) => {
              const [mx, my] = merc(lon, lat);
              if (k) q.lineTo(ox + mx * z, oy + my * z);
              else q.moveTo(ox + mx * z, oy + my * z);
            });
            q.closePath();
          }
      };
      lay(
        p,
        `win${i}`,
        `${look.then}${look.now}${tone}`,
        (q) => {
          q.save();
          q.shadowColor = "rgba(0,0,0,.85)";
          q.shadowBlur = 40 * p.px;
          q.shadowOffsetY = 18 * p.px;
          q.beginPath();
          q.roundRect(b.x, b.y, b.w, b.h, 22);
          q.fillStyle = "#060a16";
          q.fill();
          q.restore();
          q.save();
          q.beginPath();
          q.roundRect(b.x, b.y, b.w, b.h, 22);
          q.clip();
          shade(q, b, [
            [0, i ? "#0c1a33" : "#221a12"],
            [1, i ? "#060c1b" : "#0f0b09"],
          ]);
          lands(q);
          q.fillStyle = i ? "#15233f" : "#2b231b";
          q.fill();
          const im = i ? look.b : look.a;
          if (im) {
            q.imageSmoothingQuality = "high";
            q.globalAlpha = 0.96;
            q.drawImage(im, ox, oy, im.width * z, im.height * z);
            q.globalAlpha = 1;
          }
          lands(q);
          q.lineWidth = 1.5;
          q.strokeStyle = i ? "rgba(214,228,255,.5)" : "rgba(255,233,200,.48)";
          q.stroke();
          // Last year is an old photograph.
          if (!i) {
            q.globalCompositeOperation = "soft-light";
            q.fillStyle = "rgba(255,190,96,.42)";
            q.fillRect(b.x, b.y, b.w, b.h);
            q.globalCompositeOperation = "source-over";
            grain(q, b, 0.5, { sx: 1.2 });
          }
          shade(q, { x: b.x, y: b.y, w: b.w, h: b.h }, [
            [0, "rgba(0,0,0,.3)"],
            [0.2, "rgba(0,0,0,0)"],
            [0.8, "rgba(0,0,0,0)"],
            [1, "rgba(0,0,0,.42)"],
          ]);
          q.restore();
          q.beginPath();
          q.roundRect(b.x, b.y, b.w, b.h, 22);
          q.lineWidth = 3;
          q.strokeStyle = alpha(tone, 0.85);
          q.stroke();
          const yr = String(
            new Date((i ? look.now : look.then) * 1000).getUTCFullYear(),
          );
          say(
            p,
            yr,
            b.x + 22,
            b.y + b.h - 24,
            {
              size: Math.min(104, b.h * 0.25),
              color: tone,
              glow: "rgba(0,0,0,.95)",
              blur: 22,
            },
            q,
          );
        },
        {
          box: big,
          fade: e,
          dx: wide ? 0 : slide,
          dy: wide ? Math.abs(slide) * 0.6 : 0,
        },
      );
      // Each city's reading, dropped on its spot.
      const read = i ? look.is : look.was;
      let k = 0;
      for (const [id, , lat, lon, main] of CITIES) {
        const v = read[id];
        if (v == null || (!main && b.w < 1100)) continue;
        const o = out(t, 0.95 + i * 0.75 + k++ * 0.04, 0.35);
        if (o <= 0) continue;
        const [mx, my] = merc(lon, lat);
        const x = Math.max(b.x + 40, Math.min(b.x + b.w - 42, ox + mx * z));
        const y = oy + my * z;
        const s = wide ? 30 : 32;
        const txt = `${v}°`;
        g.save();
        g.globalAlpha = o;
        g.font = face(p)(s);
        const tw = g.measureText(txt).width + 18;
        g.beginPath();
        g.roundRect(x - tw / 2, y - s * 0.62, tw, s * 1.22, 9);
        g.fillStyle = "rgba(4,7,15,.84)";
        g.fill();
        const heat = Math.min(1, Math.max(0, (v - 5) / 85));
        const c =
          heat < 0.5
            ? mixHex(cold, "#ffffff", heat * 1.2)
            : mixHex("#ffffff", hot, (heat - 0.5) * 2);
        g.lineWidth = 2;
        g.strokeStyle = alpha(c, 0.75);
        g.stroke();
        say(p, txt, x, y + s * 0.35, { size: s, align: "center", color: c });
        g.restore();
      }
      // A bright line reveals each window.
      const sweep = line(t, 0.55 + i * 0.75, 0.8);
      if (sweep > 0 && sweep < 1) {
        const x = b.x + b.w * sweep;
        g.save();
        g.beginPath();
        g.roundRect(b.x, b.y, b.w, b.h, 22);
        g.clip();
        g.globalCompositeOperation = "lighter";
        const q = g.createLinearGradient(x - 150, 0, x + 8, 0);
        q.addColorStop(0, alpha(tone, 0));
        q.addColorStop(1, alpha(tone, 0.5));
        g.fillStyle = q;
        g.fillRect(x - 150, b.y, 158, b.h);
        g.restore();
      }
    });

    // Who changed the most.
    const fy = H - foot + (wide ? 74 : 62);
    const a = soft(t, 2.35, 0.5);
    say(p, swing, M, fy, {
      size: fit(g, swing, face(p, 700), W - M * 2, wide ? 50 : 48),
      weight: 700,
      a,
    });
    const n = facts.top.length;
    if (!n) return;
    const cw = (W - M * 2 - 18 * (n - 1)) / n;
    const ch = wide ? 96 : 108;
    facts.top.forEach((c, i) => {
      const e = out(t, 2.5 + i * 0.13, 0.5);
      if (e <= 0) return;
      const x = M + i * (cw + 18);
      const y = fy + 24;
      const tone = c.by >= 0 ? hot : cold;
      g.save();
      g.globalAlpha = e;
      g.translate(0, (1 - e) * 28);
      g.beginPath();
      g.roundRect(x, y, cw, ch, 16);
      g.fillStyle = "rgba(8,11,21,.9)";
      g.fill();
      g.lineWidth = 2;
      g.strokeStyle = alpha(tone, 0.7);
      g.stroke();
      const by = `${c.by > 0 ? "▲" : c.by < 0 ? "▼" : ""} ${Math.abs(c.by)}°`;
      say(p, by, x + cw - 20, y + ch * 0.66, {
        size: 52,
        align: "right",
        color: tone,
      });
      g.font = face(p)(52);
      const room = cw - g.measureText(by).width - 60;
      say(p, c.name, x + 20, y + ch * 0.44, {
        size: fit(g, c.name, face(p, 700), room, 34),
        weight: 700,
      });
      say(p, `${c.was}° then, ${c.is}° now`, x + 20, y + ch * 0.78, {
        size: fit(g, `${c.was}° then, ${c.is}° now`, face(p, 600), room, 25),
        weight: 600,
        color: alpha(p.ink, 0.75),
      });
      g.restore();
    });
    if (wide)
      tagline(p, "Radar and temperatures at the same hour", W - M, 92, {
        align: "right",
        size: 20,
        a,
      });
  };

  return (
    <Poster
      ready={!!look && !!us}
      draw={draw}
      settle={3.3}
      words={
        look && facts
          ? {
              kick: `${date}, ${hour} Eastern`,
              title:
                back === 1
                  ? "This day, last year"
                  : `This day, ${back} years ago`,
              sub: `${swing}.`,
              lines: facts.top.map(
                (c) => `${c.name}: ${c.was}° then, ${c.is}° now`,
              ),
            }
          : null
      }
      empty={
        bad ? (
          <>
            <b>The radar archive isn’t answering</b>
            <span>Try again in a minute.</span>
          </>
        ) : undefined
      }
    />
  );
}
