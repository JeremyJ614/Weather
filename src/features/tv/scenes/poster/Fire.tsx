"use client";

import { useMemo } from "react";
import { tvc } from "@/lib/tv/colors";
import { useColors, useFeed, useMapScene, useScene } from "../../core";
import { alpha } from "../video/clip";
import { ringsOf, type Geo } from "../video/kit";
import {
  face,
  fit,
  glow,
  grain,
  heading,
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
  type P,
} from "./kit";
import { Poster } from "./Poster";

type Growth = {
  fire: {
    name: string;
    acres: number;
    contained: number | null;
    state: string;
    county: string;
    started: string;
    lat: number;
    lon: number;
  } | null;
  perimeter: Geo | null;
  box: [number, number, number, number] | null;
};
const CITIES: Record<string, [string, number, number]> = {
  nyc: ["New York City", 40.735, -73.96],
  la: ["Los Angeles", 34.03, -118.28],
  chi: ["Chicago", 41.86, -87.7],
  hou: ["Houston", 29.76, -95.38],
  dfw: ["Dallas", 32.79, -96.8],
  atl: ["Atlanta", 33.76, -84.39],
  mia: ["Miami", 25.8, -80.28],
  dc: ["Washington, DC", 38.9, -77.03],
  phi: ["Philadelphia", 39.99, -75.14],
  bos: ["Boston", 42.34, -71.09],
  den: ["Denver", 39.73, -104.97],
  phx: ["Phoenix", 33.5, -112.05],
  sf: ["San Francisco", 37.72, -122.35],
  sea: ["Seattle", 47.6, -122.31],
  las: ["Las Vegas", 36.15, -115.16],
  okc: ["Oklahoma City", 35.47, -97.52],
  kc: ["Kansas City", 39.08, -94.58],
  stl: ["St. Louis", 38.63, -90.25],
  nsh: ["Nashville", 36.16, -86.78],
  clt: ["Charlotte", 35.22, -80.84],
};
const num = (v: unknown) =>
  typeof v === "number" && Number.isFinite(v) ? v : null;

/**
 * Fire Size Comparison (upgrade 12.2, zzw9:17): the biggest fire burning now, its real edge picked
 * up and laid over a city on the real map, the streets showing through the burn.
 */
export default function FirePoster() {
  const ctx = useScene();
  const colors = useColors();
  const newest = ctx.opt.pick === "newest";
  const { data, failed } = useFeed<Growth>(
    `/api/tv/fire-growth${newest ? "?pick=newest" : ""}`,
    900_000,
  );
  const lat = num(ctx.opt.lat);
  const lon = num(ctx.opt.lon);
  const [city, cLat, cLon] = useMemo<[string, number, number]>(() => {
    if (lat != null && lon != null)
      return [
        String(ctx.opt.name || "your town").replace(/, [A-Z]{2}$/, ""),
        lat,
        lon,
      ];
    return CITIES[String(ctx.opt.city)] ?? CITIES.nyc;
  }, [lat, lon, ctx.opt.name, ctx.opt.city]);

  /** The fire's edge moved over the city, keeping its true size (degrees of longitude shrink northward). */
  const over = useMemo(() => {
    if (!data?.perimeter || !data.box) return null;
    const [w, s, e, n] = data.box;
    const oLon = (w + e) / 2;
    const oLat = (s + n) / 2;
    const k =
      Math.cos((oLat * Math.PI) / 180) / Math.cos((cLat * Math.PI) / 180);
    const rings = ringsOf(data.perimeter)
      .filter((r) => r.length > 8)
      .map((r) =>
        r.map(
          ([x, y]) =>
            [cLon + (x - oLon) * k, cLat + (y - oLat)] as [number, number],
        ),
      );
    const box: [number, number, number, number] = [
      cLon - ((e - w) / 2) * k,
      cLat - (n - s) / 2,
      cLon + ((e - w) / 2) * k,
      cLat + (n - s) / 2,
    ];
    return { rings, box };
  }, [data, cLat, cLon]);

  useMapScene(
    (kit) => {
      if (!over) return;
      const c = kit.m.getCanvas();
      const r = c.clientHeight / Math.max(1, c.clientWidth);
      const cam = kit.fit(
        over.box,
        r > 1.12
          ? { top: 0.33, bottom: 0.25, left: 0.07, right: 0.07 }
          : r < 0.75
            ? { top: 0.09, bottom: 0.13, left: 0.42, right: 0.05 }
            : { top: 0.34, bottom: 0.27, left: 0.1, right: 0.1 },
      );
      kit.shot(
        { center: cam.center, zoom: cam.zoom },
        { center: cam.center, zoom: cam.zoom },
        { fixed: true },
      );
    },
    [over],
  );
  const ember = tvc(colors, "tv:pst:ember");
  const gold = tvc(colors, "tv:gold");
  const f = data?.fire ?? null;
  const say1 = useMemo(() => {
    if (!f) return null;
    const mi = f.acres / 640;
    const man = mi / 22.7;
    const fields = f.acres / 1.32;
    const n = (v: number) => Math.round(v).toLocaleString("en-US");
    return {
      acres: n(f.acres),
      name: `${f.name.replace(/\s+fire$/i, "")} Fire`,
      cells: [
        ["Square miles", mi >= 10 ? n(mi) : mi.toFixed(1)],
        man >= 1.5
          ? [
              "Manhattans",
              man >= 10 ? n(man) : man.toFixed(1).replace(".0", ""),
            ]
          : ["Football fields", n(fields)],
        ["Contained", f.contained == null ? "Not given" : `${f.contained}%`],
      ] as [string, string][],
    };
  }, [f]);
  const m = ctx.map as unknown as {
    project: (p: [number, number]) => { x: number; y: number };
  } | null;

  const draw = (p: P) => {
    if (!m || !over || !say1 || !f) return;
    const { g, W, H, t, wide, tall } = p;
    const at = (x: number, y: number) => {
      const q = m.project([x, y]);
      return [q.x / p.u, q.y / p.u] as const;
    };
    const [x0, y1] = at(over.box[0], over.box[1]);
    const [x1, y0] = at(over.box[2], over.box[3]);
    const mid = [(x0 + x1) / 2, (y0 + y1) / 2];
    const reach = Math.hypot(x1 - x0, y1 - y0) / 2 + 60;
    const key = `${city}${f.name}${f.acres}${ember}${Math.round(x0)},${Math.round(y0)},${Math.round(x1)}`;
    g.fillStyle = `rgba(4,3,6,${0.34 * soft(t, 0.1, 0.8)})`;
    g.fillRect(0, 0, W, H);

    // The burn spreads out from its heart, a hot rim running ahead of it.
    const grow = out(t, 0.8, 2.1);
    if (grow > 0) {
      const box = {
        x: x0 - 90,
        y: y0 - 90,
        w: x1 - x0 + 180,
        h: y1 - y0 + 180,
      };
      const path = () => {
        const q = new Path2D();
        for (const r of over.rings) {
          r.forEach(([x, y], i) => {
            const [a, b] = at(x, y);
            if (i) q.lineTo(a, b);
            else q.moveTo(a, b);
          });
          q.closePath();
        }
        return q;
      };
      g.save();
      if (grow < 1) {
        const r = rnd(7);
        g.beginPath();
        for (let i = 0; i <= 40; i++) {
          const a = (i / 40) * Math.PI * 2;
          const d = reach * grow * (0.84 + r() * 0.3);
          g.lineTo(mid[0] + Math.cos(a) * d, mid[1] + Math.sin(a) * d);
        }
        g.clip();
      }
      lay(
        p,
        "burn",
        key,
        (q) => {
          const s = path();
          q.save();
          q.clip(s, "evenodd");
          q.fillStyle = "rgba(20,8,5,.6)";
          q.fillRect(box.x, box.y, box.w, box.h);
          grain(q, box, 0.6, { sx: 3 });
          // Heat gathers along the inside of the edge.
          q.lineJoin = "round";
          for (const [w, a] of [
            [120, 0.1],
            [78, 0.14],
            [44, 0.2],
            [22, 0.3],
          ] as const) {
            q.lineWidth = w;
            q.strokeStyle = alpha(ember, a);
            q.stroke(s);
          }
          const r = rnd(18);
          for (let i = 0; i < 260; i++) {
            const x = box.x + r() * box.w;
            const y = box.y + r() * box.h;
            q.globalAlpha = r() * 0.8;
            q.fillStyle = r() < 0.4 ? "#ffd9a0" : ember;
            const z = 1.4 + r() * 3.4;
            q.fillRect(x, y, z, z);
          }
          q.restore();
          q.save();
          q.lineJoin = "round";
          q.shadowColor = ember;
          q.shadowBlur = 42 * p.px;
          q.lineWidth = 9;
          q.strokeStyle = ember;
          q.stroke(s);
          q.shadowBlur = 16 * p.px;
          q.lineWidth = 4;
          q.strokeStyle = "#ffe9c4";
          q.stroke(s);
          q.restore();
        },
        { box, fade: 1 },
      );
      g.restore();
      // It breathes like coals.
      lay(
        p,
        "heat",
        key,
        (q) => {
          const s = path();
          q.lineJoin = "round";
          q.shadowColor = ember;
          q.shadowBlur = 80 * p.px;
          q.lineWidth = 12;
          q.strokeStyle = ember;
          q.stroke(s);
        },
        {
          box,
          fade: grow >= 1 ? 0.3 + 0.26 * Math.sin(t * 2.1) : 0,
          mix: "lighter",
        },
      );
      // Sparks lift off the burn.
      const r = rnd(29);
      g.save();
      g.globalCompositeOperation = "lighter";
      for (let i = 0; i < 40; i++) {
        const life = 1.6 + r() * 2.4;
        const off = r() * life;
        const k = ((t + off) % life) / life;
        const sx = x0 + r() * (x1 - x0);
        const sy = y0 + (y1 - y0) * (0.25 + r() * 0.75);
        if (Math.hypot(sx - mid[0], sy - mid[1]) > reach * grow) continue;
        g.globalAlpha = Math.sin(k * Math.PI) * 0.85;
        g.fillStyle = i % 3 ? ember : "#ffe3b0";
        const z = 2 + r() * 3.6;
        g.beginPath();
        g.arc(
          sx + Math.sin(k * 7 + i) * 18 + k * 34,
          sy - k * 230,
          z * (1 - k * 0.5),
          0,
          7,
        );
        g.fill();
      }
      g.restore();
    }

    lay(p, "shade", `${wide}`, (q) => {
      if (wide)
        shade(
          q,
          { x: 0, y: 0, w: W, h: H },
          [
            [0, "rgba(6,3,4,.97)"],
            [0.34, "rgba(6,3,4,.88)"],
            [0.54, "rgba(6,3,4,0)"],
          ],
          "right",
        );
      else {
        shade(q, { x: 0, y: 0, w: W, h: H * 0.44 }, [
          [0, "rgba(6,3,4,.98)"],
          [0.62, "rgba(6,3,4,.82)"],
          [1, "rgba(6,3,4,0)"],
        ]);
        shade(q, { x: 0, y: H * 0.68, w: W, h: H * 0.32 }, [
          [0, "rgba(6,3,4,0)"],
          [0.4, "rgba(6,3,4,.86)"],
          [1, "rgba(6,3,4,.98)"],
        ]);
      }
      glow(q, wide ? 0 : W * 0.5, H + 60, W * 0.6, ember, 0.2);
    });
    const M = 64;
    const hw = wide ? W * 0.36 : W - M * 2;
    const hot: [string, string, string] = [
      "#fff1cf",
      mixHex(ember, "#ffffff", 0.18),
      mixHex(ember, "#4a0a00", 0.42),
    ];
    const y = heading(p, {
      kick: newest
        ? "The newest big wildfire"
        : "The biggest wildfire right now",
      lines: ["WHAT IF IT WAS", city.toUpperCase()],
      x: M,
      y: 92,
      w: hw,
      max: wide ? 190 : tall ? 168 : 136,
      accent: gold,
      last: hot,
    });
    const line1 = `The ${say1.name} (${f.county ? `${f.county} County, ` : ""}${f.state}) at its true size`;
    const s1 = setIn(
      g,
      line1,
      face(p, 700),
      { w: hw, h: wide ? 130 : 56 },
      { max: 44, min: 22, lead: 1.06 },
    );
    s1.lines.forEach((l, i) =>
      say(p, l, M, y + 14 + (i + 1) * s1.lead - s1.size * 0.12, {
        size: s1.size,
        weight: 700,
        color: alpha(p.ink, 0.88),
        a: soft(t, 0.6, 0.5),
      }),
    );

    // How big is that, really.
    const n = say1.cells.length + 1;
    const fy = wide
      ? y + 14 + s1.lines.length * s1.lead + 40
      : H - (tall ? 262 : 232);
    const big = `${say1.acres} acres`;
    const bs = wide ? 92 : 84;
    const e0 = out(t, 2.2, 0.5);
    const shown = `${Math.round(f.acres * line(t, 0.8, 2.1)).toLocaleString("en-US")} acres`;
    say(p, shown, M, wide ? fy + bs * 0.8 : fy - 22, {
      size: fit(g, big, face(p), hw, bs),
      a: Math.max(e0, soft(t, 0.8, 0.4)),
      color: p.ink,
      glow: "rgba(0,0,0,.9)",
      blur: 18,
    });
    const cw = wide ? (hw - 16) / 2 : (W - M * 2 - 32) / 3;
    const ch = wide ? 120 : 112;
    say1.cells.forEach(([label, v], i) => {
      const e = out(t, 2.35 + i * 0.12, 0.5);
      if (e <= 0) return;
      const x = wide ? M + (i % 2) * (cw + 16) : M + i * (cw + 16);
      const yy = wide ? fy + 110 + Math.floor(i / 2) * (ch + 16) : fy + 6;
      const w = wide && i === n - 2 && i % 2 === 0 ? hw : cw;
      g.save();
      g.globalAlpha = e;
      g.translate(0, (1 - e) * 28);
      g.beginPath();
      g.roundRect(x, yy, w, ch, 16);
      g.fillStyle = "rgba(17,9,8,.9)";
      g.fill();
      g.lineWidth = 2;
      g.strokeStyle = alpha(ember, 0.62);
      g.stroke();
      say(p, v, x + 20, yy + ch * 0.55, {
        size: fit(g, v, face(p), w - 40, 60),
        color: i === 2 ? p.ink : mixHex(ember, "#ffffff", 0.42),
      });
      tagline(p, label, x + 20, yy + ch - 20, {
        size: fit(
          g,
          label.toUpperCase(),
          face(p, 700, "mono"),
          (w - 40) * 0.84,
          19,
        ),
      });
      g.restore();
    });
  };

  return (
    <Poster
      ready={!!over && !!say1 && !!ctx.map}
      draw={draw}
      settle={3.2}
      words={
        say1 && f
          ? {
              kick: newest
                ? "The newest big wildfire"
                : "The biggest wildfire right now",
              title: `The ${say1.name} laid over ${city}`,
              sub: `${say1.acres} acres at its true size.`,
              lines: say1.cells.map(([l, v]) => `${l}: ${v}`),
            }
          : null
      }
      empty={
        (data && !over) || (failed && !data) ? (
          <>
            <b>
              {data
                ? "No mapped fire right now"
                : "The fire maps aren’t answering"}
            </b>
            <span>
              {data
                ? "No large fire has a mapped edge today."
                : "Try again in a minute."}
            </span>
          </>
        ) : undefined
      }
    />
  );
}
