"use client";

import { useMemo, useState } from "react";
import { tvc } from "@/lib/tv/colors";
import { useColors, useFeed, useScene } from "../../core";
import { alpha } from "../video/clip";
import {
  face,
  fit,
  glow,
  grain,
  heading,
  lay,
  mixHex,
  out,
  rnd,
  say,
  setIn,
  shade,
  soft,
  tagline,
  type G,
  type P,
} from "./kit";
import { Poster } from "./Poster";

/** The climate record of each city (its "threaded" station), and the part of the country it is in. */
const CITIES: Record<string, string> = {
  ne: "BUF SYR ROC ERI BOS ORH BTV PWM CAR ALB BGM NYC PHL BWI DCA PIT CON",
  mw: "MSP DLH MKE ORD DTW CLE GRR MQT GRB MSN DSM OMA FSD IND CMH STL MCI INL ABR FAR BIS ANJ",
  west: "DEN SLC BIL GTF MSO BOI GEG FLG CYS CPR LND RNO ABQ GJT HVR",
  ak: "ANC FAI JNU",
};
const REGION: Record<string, { in: string[]; title: string }> = {
  us: { in: ["ne", "mw", "west", "ak"], title: "SNOWIEST CITIES" },
  low: { in: ["ne", "mw", "west"], title: "SNOWIEST CITIES" },
  ne: { in: ["ne"], title: "SNOWIEST IN THE NORTHEAST" },
  mw: { in: ["mw"], title: "SNOWIEST IN THE MIDWEST" },
  west: { in: ["west"], title: "SNOWIEST IN THE WEST" },
};
const HOST = "https://data.rcc-acis.org/MultiStnData?params=";
type Row = {
  meta: { sids: string[]; name?: string; state?: string };
  data: unknown[];
};
type City = {
  id: string;
  name: string;
  st: string;
  total: number;
  normal: number | null;
  /** Snow by day, and the running total after it. */
  bands: { day: number; from: number; to: number }[];
};
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const DAY = 86_400_000;

/** Which winter to show: this one, or the last while this one has barely begun. */
function winter(pick: string, now: number) {
  const d = new Date(now);
  const y = d.getUTCFullYear();
  const m = d.getUTCMonth();
  let start = m >= 6 ? y : y - 1;
  const early = m >= 6 && (m < 9 || (m === 9 && d.getUTCDate() < 20));
  if (pick === "last" || (pick !== "now" && early)) start -= 1;
  const end = Math.min(now - 30 * 3_600_000, Date.UTC(start + 1, 5, 30));
  return {
    start,
    from: `${start}-07-01`,
    to: iso(end),
    done: end === Date.UTC(start + 1, 5, 30),
  };
}

/**
 * Snow Leaderboard (upgrade 12.2, zzw9:12): the season's snow in the country's climate cities as
 * cores cut out of the snowpack. Every band is one day's real snowfall, they pile up day by day
 * beside a yardstick, and the dashes mark what is normal by now.
 */
export default function SnowPoster() {
  const ctx = useScene();
  const colors = useColors();
  const [now] = useState(() => Date.now());
  const region = REGION[String(ctx.opt.region)] ? String(ctx.opt.region) : "us";
  const w = useMemo(
    () => winter(String(ctx.opt.season ?? "auto"), now),
    [ctx.opt.season, now],
  );
  const sids = REGION[region].in
    .flatMap((k) => CITIES[k].split(" "))
    .map((x) => `${x}thr`)
    .join(",");
  const ask = (o: object) =>
    HOST + encodeURIComponent(JSON.stringify({ sids, ...o }));
  const days = useFeed<{ data: Row[] }>(
    ask({
      sdate: w.from,
      edate: w.to,
      meta: "sids,name,state",
      elems: [{ name: "snow" }],
    }),
    3_600_000,
  );
  const norms = useFeed<{ data: Row[] }>(
    ask({
      sdate: w.to,
      edate: w.to,
      meta: "sids",
      elems: [
        {
          name: "snow",
          interval: "dly",
          duration: "std",
          season_start: "07-01",
          reduce: "sum",
          normal: "1",
        },
      ],
    }),
    3_600_000,
  );
  const by = String(ctx.opt.rank ?? "snow");
  const all = useMemo<City[]>(() => {
    if (!days.data || (!norms.data && !norms.failed)) return [];
    const id = (r: Row) =>
      r.meta.sids.find((s) => s.includes("thr"))?.slice(0, 3) ?? "";
    const norm = new Map(
      (norms.data?.data ?? []).map((r) => [
        id(r),
        parseFloat(String(r.data[0])),
      ]),
    );
    const out: City[] = [];
    for (const r of days.data.data) {
      let sum = 0;
      let gone = 0;
      const bands: City["bands"] = [];
      (r.data as string[][]).forEach(([v], day) => {
        if (v === "M") gone++;
        const n = parseFloat(v);
        if (!(n > 0)) return;
        bands.push({ day, from: sum, to: sum + n });
        sum += n;
      });
      // A record with weeks missing can't be ranked fairly.
      if (gone > 14) continue;
      const n = norm.get(id(r));
      out.push({
        id: id(r),
        name: (r.meta.name ?? id(r))
          .replace(/ (County )?Area$/, "")
          .replace("-St Paul", "–St. Paul")
          .replace(/^St /, "St. "),
        st: r.meta.state ?? "",
        total: Math.round(sum * 10) / 10,
        normal: n != null && Number.isFinite(n) ? n : null,
        bands,
      });
    }
    const over = (c: City) => (c.normal == null ? -999 : c.total - c.normal);
    return out
      .filter((c) => c.total >= 0.1)
      .sort((a, b) => (by === "over" ? over(b) - over(a) : b.total - a.total));
  }, [days.data, norms.data, norms.failed, by]);

  const snow = tvc(colors, "tv:pst:snow");
  const deep = tvc(colors, "tv:pst:shade");
  const above = tvc(colors, "tv:pst:above");
  const below = tvc(colors, "tv:pst:below");
  const gold = tvc(colors, "tv:gold");
  const title = by === "over" ? "FURTHEST AHEAD ON SNOW" : REGION[region].title;
  const season = `${w.start}–${String(w.start + 1).slice(2)}`;
  const dayName = (i: number) =>
    new Date(Date.parse(`${w.from}T12:00:00Z`) + i * DAY).toLocaleDateString(
      "en-US",
      { month: "short", day: "numeric", timeZone: "UTC" },
    );
  const lastDay = Math.round((Date.parse(w.to) - Date.parse(w.from)) / DAY);
  const kick = `${season} season snow${w.done ? "" : ` · through ${dayName(lastDay)}`}`;
  const firstDay = Math.max(
    0,
    Math.min(
      lastDay - 1,
      ...all.slice(0, 9).map((c) => c.bands[0]?.day ?? lastDay),
    ) - 2,
  );
  const flakes = ctx.tier === "high" ? 110 : 54;

  const draw = (p: P) => {
    const { g, W, H, t, wide, tall } = p;
    const M = 64;
    const story = H / W > 1.5;
    const n = Math.min(all.length, wide ? 9 : tall ? 6 : 5);
    const top = all.slice(0, n);
    const base = H - (wide ? 226 : story ? 380 : tall ? 262 : 232);
    const hw = wide ? W - M * 2 : W - M * 2;

    lay(p, "bg", `${wide}`, (q) => {
      shade(q, { x: 0, y: 0, w: W, h: H }, [
        [0, "#070d20"],
        [0.55, "#142549"],
        [1, "#24406f"],
      ]);
      const r = rnd(3);
      for (let i = 0; i < 150; i++) {
        q.globalAlpha = 0.2 + r() * 0.7;
        q.fillStyle = "#dfeaff";
        const s = 0.8 + r() * 1.8;
        q.fillRect(r() * W, r() * H * 0.55, s, s);
      }
      q.globalAlpha = 1;
      const mx = W * (wide ? 0.9 : 0.84);
      const my = H * (wide ? 0.2 : 0.3);
      glow(q, mx, my, 420, "#cfe0ff", 0.24);
      // Two ranks of pines under the moon.
      const wood = (
        y: number,
        size: number,
        c: string,
        seed: number,
        step: number,
      ) => {
        const z = rnd(seed);
        q.fillStyle = c;
        for (let x = -40; x < W + 40; x += step * (0.6 + z() * 0.8)) {
          const h = size * (0.6 + z() * 0.75);
          q.beginPath();
          q.moveTo(x, y - h);
          for (let k = 1; k <= 5; k++) {
            const yy = y - h + (h * k) / 5;
            const ww = h * 0.058 * k;
            q.lineTo(x + ww, yy);
            q.lineTo(x + ww * 0.5, yy - 3);
          }
          for (let k = 5; k >= 1; k--) {
            const yy = y - h + (h * k) / 5;
            const ww = h * 0.058 * k;
            q.lineTo(x - ww * 0.5, yy - 3);
            q.lineTo(x - ww, yy);
          }
          q.fill();
        }
      };
      wood(base + 6, 230, "#152a50", 8, 44);
      shade(q, { x: 0, y: base - 190, w: W, h: 200 }, [
        [0, "rgba(60,96,158,0)"],
        [1, "rgba(80,120,184,.55)"],
      ]);
      wood(base + 14, 150, "#0c1a36", 21, 38);
      // Drifted ground.
      q.beginPath();
      q.moveTo(0, H);
      q.lineTo(0, base - 6);
      for (let x = 0; x <= W; x += 30)
        q.lineTo(x, base + Math.sin(x / 150) * 7 + Math.sin(x / 61) * 4);
      q.lineTo(W, H);
      const f = q.createLinearGradient(0, base, 0, H);
      f.addColorStop(0, mixHex(snow, deep, 0.25));
      f.addColorStop(0.16, mixHex(deep, "#142549", 0.34));
      f.addColorStop(1, "#081024");
      q.fillStyle = f;
      q.fill();
      grain(q, { x: 0, y: 0, w: W, h: H }, 0.22, { sx: 1.5 });
    });

    const titleEnd = heading(p, {
      kick,
      lines: [title],
      x: M,
      y: 92,
      w: hw,
      max: wide ? 150 : story ? 210 : 176,
      accent: gold,
    });
    // The date runs while the snow piles up.
    const run = soft(t, 0.7, 3.1);
    const day = firstDay + (lastDay + 1 - firstDay) * run;
    const a = soft(t, 0.35, 0.5);
    const note = "Every band is one day’s snow. Dashes: normal by now.";
    const ns = fit(g, note, face(p, 600, "body"), hw * (wide ? 0.5 : 0.72), 28);
    say(p, note, M, titleEnd + 40, {
      size: ns,
      weight: 600,
      kind: "body",
      color: alpha(p.ink, 0.78),
      a,
    });
    say(
      p,
      dayName(Math.min(lastDay, Math.floor(day))).toUpperCase(),
      W - M,
      titleEnd + 46,
      { size: 46, align: "right", color: gold, a },
    );

    // The yardstick on the left sets the scale for every core.
    const rule = 74;
    const x0 = M - 14 + rule;
    const gap = wide ? 34 : 22;
    const cw = (W - M + 14 - x0 - gap * n) / n;
    const roof = titleEnd + (tall ? 168 : 150);
    const high = Math.max(
      1,
      ...top.map((c) => Math.max(c.total, c.normal ?? 0)),
    );
    const z = (base - roof) / high;
    lay(
      p,
      "rule",
      `${z}`,
      (q) => {
        const x = M - 22;
        const y = roof - 26;
        const wood = q.createLinearGradient(x, 0, x + 56, 0);
        wood.addColorStop(0, "#c9964f");
        wood.addColorStop(0.5, "#efc684");
        wood.addColorStop(1, "#a87335");
        q.save();
        q.shadowColor = "rgba(0,0,0,.6)";
        q.shadowBlur = 20 * p.px;
        q.fillStyle = wood;
        q.beginPath();
        q.roundRect(x, y, 56, base - y + 14, 6);
        q.fill();
        q.restore();
        grain(q, { x, y, w: 56, h: base - y + 14 }, 0.5, { sx: 0.8, sy: 30 });
        const big = [1, 2, 5, 10, 20, 50].find((s) => s * z >= 62) ?? 50;
        const small = big / 5;
        q.fillStyle = "#3a2208";
        for (let v = 0; v <= high + small; v += small) {
          const yy = base - v * z;
          if (yy < y + 6) break;
          const main = Math.abs(v / big - Math.round(v / big)) < 1e-6;
          q.fillRect(x + 56 - (main ? 22 : 12), yy - 1, main ? 22 : 12, 2);
          if (main && v > 0)
            say(
              p,
              `${Math.round(v)}`,
              x + 30,
              yy + 10,
              { size: 28, align: "right", color: "#3a2208" },
              q,
            );
        }
      },
      {
        box: { x: M - 50, y: roof - 60, w: 120, h: base - roof + 100 },
        fade: a,
      },
    );

    top.forEach((c, i) => {
      const x = x0 + gap / 2 + i * (cw + gap);
      const h = Math.max(2, c.total * z);
      const box = { x: x - 6, y: base - h - 4, w: cw + 12, h: h + 4 };
      const now = c.bands.reduce(
        (s, b) =>
          b.day <= day ? s + (b.to - b.from) * Math.min(1, day - b.day) : s,
        0,
      );
      const lit = Math.min(h, now * z);
      if (lit > 1) {
        g.save();
        g.beginPath();
        g.rect(x - 8, base - lit, cw + 16, lit + 8);
        g.clip();
        lay(
          p,
          `core${i}`,
          `${c.id}${c.total}${z}${snow}${deep}`,
          (q) => core(q, c, x, base, cw, z, snow, deep),
          { box },
        );
        g.restore();
        // The soft fresh top.
        lay(
          p,
          "cap",
          `${cw}${snow}${deep}`,
          (q) => {
            q.save();
            q.shadowColor = "rgba(4,12,36,.55)";
            q.shadowBlur = 12 * p.px;
            q.shadowOffsetY = 8 * p.px;
            q.beginPath();
            q.moveTo(-10, 40);
            q.bezierCurveTo(-14, 14, cw * 0.2, 6, cw * 0.46, 8);
            q.bezierCurveTo(cw * 0.7, 2, cw + 14, 12, cw + 10, 40);
            q.bezierCurveTo(cw * 0.8, 52, cw * 0.3, 46, -10, 40);
            const f = q.createLinearGradient(0, 4, 0, 50);
            f.addColorStop(0, "#ffffff");
            f.addColorStop(0.55, snow);
            f.addColorStop(1, deep);
            q.fillStyle = f;
            q.fill();
            q.restore();
          },
          {
            box: { x: -30, y: -20, w: cw + 60, h: 100 },
            dx: x,
            dy: base - lit - 34,
          },
        );
      }
      const e = out(t, 0.8 + i * 0.07, 0.5);
      if (c.normal != null && c.normal * z > 6) {
        const ny = base - c.normal * z;
        g.save();
        g.globalAlpha = e;
        g.setLineDash([12, 8]);
        g.lineWidth = 7;
        g.strokeStyle = "rgba(5,10,26,.55)";
        g.beginPath();
        g.moveTo(x - 9, ny);
        g.lineTo(x + cw + 9, ny);
        g.stroke();
        g.lineWidth = 4;
        g.strokeStyle = gold;
        g.stroke();
        g.restore();
      }
      const size = Math.min(wide ? 66 : 74, cw * 0.52);
      // The number steps over the dashes rather than sitting on them.
      let vy = base - lit - 48;
      const dashAt = c.normal != null ? base - c.normal * z : -1;
      if (dashAt > vy - size * 0.8 && dashAt < vy + 14) vy = dashAt - 14;
      say(p, `${now.toFixed(now >= 99.95 ? 0 : 1)}″`, x + cw / 2, vy, {
        size: fit(g, `${c.total.toFixed(1)}″`, face(p), cw + gap * 0.7, size),
        align: "center",
        a: e,
        glow: "rgba(4,10,28,.9)",
        blur: 14,
      });
      if (lit > 130) {
        const s = Math.min(cw * 0.8, 110);
        say(p, `${i + 1}`, x + cw / 2 + 2, base - 24 + 2, {
          size: s,
          align: "center",
          color: "rgba(255,255,255,.9)",
          a: e,
        });
        say(p, `${i + 1}`, x + cw / 2, base - 24, {
          size: s,
          align: "center",
          color: mixHex(deep, "#132a57", 0.5),
          a: e,
        });
      }
      g.save();
      g.globalAlpha = e;
      const name = setIn(
        g,
        c.name.toUpperCase(),
        face(p, 700),
        { w: cw + gap * 0.62, h: 66 },
        { max: wide ? 32 : 31, min: 14, lead: 1 },
      );
      const ly = base + 54;
      name.lines
        .slice(0, 2)
        .forEach((l, k) =>
          say(p, l, x + cw / 2, ly + k * name.lead, {
            size: name.size,
            weight: 700,
            align: "center",
            glow: "rgba(4,10,28,.8)",
            blur: 8,
          }),
        );
      const yy = ly + Math.min(2, name.lines.length) * name.lead + 6;
      if (c.normal != null) {
        const d = c.total - c.normal;
        const txt = `${d >= 0 ? "▲" : "▼"} ${Math.abs(d).toFixed(1)}″`;
        say(p, txt, x + cw / 2, yy, {
          size: 27,
          weight: 700,
          align: "center",
          color: d >= 0 ? above : below,
        });
      }
      g.restore();
    });

    // Snow falls in front, near flakes bigger and faster.
    const r = rnd(44);
    g.save();
    for (let i = 0; i < flakes; i++) {
      const d = 0.4 + r() * 1.1;
      const fx = r() * W;
      const fy = r() * H;
      const y = (fy + t * 74 * d) % (H + 20);
      g.globalAlpha = 0.24 + d * 0.38;
      g.fillStyle = "#fff";
      g.beginPath();
      g.arc(
        (fx + Math.sin(t * 0.8 + i) * 20 * d + W) % W,
        y - 10,
        1.4 + d * 2.2,
        0,
        7,
      );
      g.fill();
    }
    g.restore();
    tagline(p, "Furthest from normal: ▲ ahead, ▼ behind", W - M, 92, {
      size: wide ? 20 : 0.01,
      align: "right",
      a: a * 0.9,
    });
  };

  const words = all[0]
    ? {
        kick,
        title: title.charAt(0) + title.slice(1).toLowerCase(),
        sub: `${all[0].name} leads with ${all[0].total.toFixed(1)} inches${all[0].normal != null ? `, ${Math.abs(all[0].total - all[0].normal).toFixed(1)} ${all[0].total >= all[0].normal ? "above" : "below"} normal` : ""}.`,
        lines: all
          .slice(1, 6)
          .map(
            (c, i) =>
              `${i + 2}. ${c.name}, ${c.st}: ${c.total.toFixed(1)} inches`,
          ),
      }
    : null;
  return (
    <Poster
      ready={all.length > 0}
      draw={draw}
      settle={4.1}
      words={words}
      empty={
        (days.data && (norms.data || norms.failed) && !all.length) ||
        (days.failed && !days.data) ? (
          <>
            <b>
              {days.data
                ? "No snow on the board yet"
                : "The snow records aren’t answering"}
            </b>
            <span>
              {days.data
                ? "Pick last winter in the options to see how it ended."
                : "Try again in a minute."}
            </span>
          </>
        ) : undefined
      }
    />
  );
}

/** One core of snow: a band for each day it fell, the light on its left, cold shade on its right. */
function core(
  q: G,
  c: City,
  x: number,
  base: number,
  w: number,
  z: number,
  snow: string,
  deep: string,
) {
  const r = rnd(
    c.id.charCodeAt(0) * 971 + c.id.charCodeAt(1) * 31 + c.id.charCodeAt(2),
  );
  const wob = (y: number, k: number) => y + Math.sin(k * 1.7 + y * 0.13) * 1.8;
  for (const b of c.bands) {
    const y0 = base - b.from * z;
    const y1 = base - b.to * z;
    const tone = mixHex(snow, deep, 0.04 + r() * 0.3);
    q.fillStyle = tone;
    q.beginPath();
    q.moveTo(x, y0 + 2);
    for (let k = 0; k <= 6; k++) q.lineTo(x + (w * k) / 6, wob(y1, k));
    q.lineTo(x + w, y0 + 2);
    q.fill();
    // The old crust each new fall landed on.
    q.beginPath();
    for (let k = 0; k <= 6; k++) {
      const px = x + (w * k) / 6;
      if (k) q.lineTo(px, wob(y1, k));
      else q.moveTo(px, wob(y1, k));
    }
    q.lineWidth = Math.min(2.6, Math.max(0.8, (y0 - y1) * 0.3));
    q.strokeStyle = alpha(mixHex(deep, "#21457f", 0.5), 0.62);
    q.stroke();
  }
  const top = base - c.total * z;
  const b = { x, y: top - 3, w, h: base - top + 5 };
  q.save();
  q.globalCompositeOperation = "source-atop";
  grain(q, b, 0.5, { sx: 1.7 });
  grain(q, b, 0.3, { sx: 6, sy: 4 });
  shade(
    q,
    b,
    [
      [0, "rgba(255,255,255,.75)"],
      [0.16, "rgba(255,255,255,.2)"],
      [0.5, "rgba(40,84,160,.05)"],
      [1, "rgba(18,46,104,.62)"],
    ],
    "right",
  );
  for (let i = 0; i < b.h * 0.22; i++) {
    q.globalAlpha = r();
    q.fillStyle = "#fff";
    q.fillRect(x + r() * w, b.y + r() * b.h, 1.8, 1.8);
  }
  q.restore();
}
