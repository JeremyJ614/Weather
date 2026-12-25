"use client";

import { useMemo } from "react";
import { STATE_NAMES } from "@/lib/geo/stateNames";
import { tvc } from "@/lib/tv/colors";
import { useColors, useFeed, useScene } from "../../core";
import { projectIn } from "@/lib/map/usAlbers";
import { useLand } from "../video/kit";
import { alpha } from "../video/clip";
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
  say,
  shade,
  soft,
  tagline,
  vignette,
  type G,
  type P,
} from "./kit";
import { Poster } from "./Poster";

type Rep = {
  kind: string;
  type: string;
  mag: number | null;
  unit: string;
  city: string;
  county: string;
  st: string;
  lat: number;
  lon: number;
  valid: string;
};
const HAZ = [
  ["tornado", "Tornado", "Tornadoes"],
  ["hail", "Hail", "Hail"],
  ["wind", "Wind", "Wind"],
] as const;
type Haz = (typeof HAZ)[number][0];
type Cell = {
  x: number;
  y: number;
  n: number;
  by: Record<Haz, number>;
  top: Haz;
  where: string;
};
const R = 11.5;

/** Reports gathered into honeycomb cells on the country's own flat map. */
function comb(reps: Rep[]): Cell[] {
  const w = R * Math.sqrt(3);
  const h = R * 1.5;
  const cells = new Map<string, Cell & { at: Map<string, number> }>();
  for (const r of reps) {
    const q = projectIn(0, r.lon, r.lat);
    let best = "";
    let bd = Infinity;
    let bx = 0;
    let by = 0;
    const row = Math.round(q.y / h);
    for (const j of [row - 1, row, row + 1]) {
      const off = j & 1 ? w / 2 : 0;
      const i = Math.round((q.x - off) / w);
      const x = i * w + off;
      const y = j * h;
      const d = (x - q.x) ** 2 + (y - q.y) ** 2;
      if (d < bd) {
        bd = d;
        best = `${i},${j}`;
        bx = x;
        by = y;
      }
    }
    let c = cells.get(best);
    if (!c) {
      c = {
        x: bx,
        y: by,
        n: 0,
        by: { tornado: 0, hail: 0, wind: 0 },
        top: "wind",
        where: "",
        at: new Map(),
      };
      cells.set(best, c);
    }
    c.n++;
    c.by[r.kind as Haz]++;
    const place = `${r.county}|${r.st}`;
    c.at.set(place, (c.at.get(place) ?? 0) + 1);
  }
  return [...cells.values()].map((c) => {
    const [place] = [...c.at.entries()].sort((a, b) => b[1] - a[1])[0];
    const [county, st] = place.split("|");
    // A single tornado outranks a pile of wind reports: it is the one people look for.
    const top: Haz = c.by.tornado
      ? "tornado"
      : c.by.hail >= c.by.wind
        ? "hail"
        : "wind";
    return { ...c, top, where: `${county.replace(/ County$/i, "")}, ${st}` };
  });
}

const hexPath = (g: G, x: number, y: number, r: number, sq: number) => {
  g.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 3) * i + Math.PI / 6;
    const px = x + Math.cos(a) * r;
    const py = y + Math.sin(a) * r * sq;
    if (i) g.lineTo(px, py);
    else g.moveTo(px, py);
  }
  g.closePath();
};

/**
 * Storm Report Heat Grid (upgrade 12.2, zzw9:6): the country laid back like a table at night, with
 * a glass column over every honeycomb cell that had reports. Height is how many, color is what kind.
 */
export default function HeatPoster() {
  const ctx = useScene();
  const colors = useColors();
  const { land } = useLand();
  const hours = [12, 24, 48].includes(Number(ctx.opt.hours))
    ? Number(ctx.opt.hours)
    : 24;
  const day = /^\d{4}-\d{2}-\d{2}$/.test(String(ctx.opt.day ?? ""))
    ? String(ctx.opt.day)
    : "";
  const url = day
    ? `/api/reports?from=${day}T12:00:00Z&to=${new Date(Date.parse(`${day}T12:00:00Z`) + 86_400_000).toISOString().replace(".000", "")}`
    : `/api/reports?hours=${hours}`;
  const { data, failed } = useFeed<{ reports: Rep[] }>(
    url,
    day ? 3_600_000 : 300_000,
  );
  const reps = useMemo(
    () => (data?.reports ?? []).filter((r) => HAZ.some(([k]) => k === r.kind)),
    [data],
  );
  const cells = useMemo(() => comb(reps).sort((a, b) => a.y - b.y), [reps]);
  const count = useMemo(() => {
    const by = { tornado: 0, hail: 0, wind: 0 };
    const st = new Map<string, number>();
    for (const r of reps) {
      by[r.kind as Haz]++;
      st.set(r.st, (st.get(r.st) ?? 0) + 1);
    }
    const lead = [...st.entries()].sort((a, b) => b[1] - a[1])[0];
    return { by, lead };
  }, [reps]);
  const most = Math.max(1, ...cells.map((c) => c.n));
  const tint: Record<Haz, string> = {
    tornado: tvc(colors, "tv:vr:tornado"),
    hail: tvc(colors, "tv:vr:hail"),
    wind: tvc(colors, "tv:vr:wind"),
  };
  const gold = tvc(colors, "tv:gold");
  const when = day
    ? new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", {
        weekday: "long",
        month: "long",
        day: "numeric",
        year: "numeric",
        timeZone: "UTC",
      })
    : `The last ${hours} hours`;
  const kick = `Storm reports · ${when}`;
  const leadName = count.lead
    ? (STATE_NAMES[count.lead[0]] ?? count.lead[0])
    : "";

  const draw = (p: P) => {
    if (!land) return;
    const { g, W, H, t, wide, tall } = p;
    const M = 64;
    const [lx, ly, lw, lh] = land.box;
    const SQ = 0.66;
    const area = wide
      ? { x: W * 0.36, y: H * 0.2, w: W * 0.62, h: H * 0.66 }
      : {
          x: 14,
          y: tall ? H * 0.36 : 380,
          w: W - 28,
          h: tall ? H * 0.4 : H - 380 - 250,
        };
    const k = Math.min(area.w / lw, area.h / (lh * SQ));
    const ox = area.x + (area.w - lw * k) / 2;
    const oy = area.y + (area.h - lh * k * SQ) / 2 + (wide ? 40 : 30);
    // Lines run toward a point far behind the picture, so the table tips away.
    const P0 = 0.86;
    const mid = area.x + area.w / 2;
    const at = (x: number, y: number): [number, number, number] => {
      const v = (y - ly) / lh;
      const s = P0 + (1.06 - P0) * v;
      return [
        mid + (ox + (x - lx) * k - mid) * s,
        oy + (y - ly) * k * SQ * (0.93 + 0.07 * v),
        s,
      ];
    };

    lay(p, "bg", `${wide}`, (q) => {
      shade(q, { x: 0, y: 0, w: W, h: H }, [
        [0, "#0a0f1f"],
        [0.5, "#060914"],
        [1, "#020308"],
      ]);
      glow(
        q,
        mid,
        oy + lh * k * SQ * 0.4,
        Math.max(W, H) * 0.6,
        "#2a4a8f",
        0.42,
      );
      grain(q, { x: 0, y: 0, w: W, h: H }, 0.3, { sx: 1.6 });
      // The country as a slab: the drop shadow, the side, then the lit top.
      const outline = (dy: number) => {
        q.beginPath();
        for (const r of land.rings) {
          r.pts.forEach((v, i) => {
            const [a, b] = at(v.x, v.y);
            if (i) q.lineTo(a, b + dy);
            else q.moveTo(a, b + dy);
          });
          q.closePath();
        }
      };
      q.save();
      q.shadowColor = "rgba(0,0,0,.9)";
      q.shadowBlur = 70 * p.px;
      q.shadowOffsetY = 60 * p.px;
      outline(26);
      q.fillStyle = "#04070f";
      q.fill();
      q.restore();
      for (let i = 26; i > 0; i -= 2) {
        outline(i);
        q.fillStyle = mixHex("#2b4274", "#050914", i / 26);
        q.fill();
      }
      // The coast: only the outer half of this line shows once the top is painted.
      outline(0);
      q.lineJoin = "round";
      q.lineWidth = 6;
      q.strokeStyle = "rgba(206,224,255,.9)";
      q.stroke();
      const top = q.createLinearGradient(0, oy, 0, oy + lh * k * SQ);
      top.addColorStop(0, "#101a33");
      top.addColorStop(1, "#1a2949");
      q.fillStyle = top;
      q.fill();
      q.save();
      outline(0);
      q.clip();
      // An empty honeycomb is etched over the whole country.
      const w = R * Math.sqrt(3);
      const h = R * 1.5;
      q.lineWidth = 1;
      q.strokeStyle = "rgba(150,186,255,.13)";
      for (let j = Math.floor(ly / h); j * h < ly + lh + h; j++)
        for (let i = Math.floor(lx / w) - 1; i * w < lx + lw + w; i++) {
          const [a, b, s] = at(i * w + (j & 1 ? w / 2 : 0), j * h);
          hexPath(q, a, b, R * k * s * 0.97, SQ);
          q.stroke();
        }
      q.restore();
      outline(0);
      q.lineWidth = 1.7;
      q.strokeStyle = "rgba(196,216,255,.4)";
      q.stroke();
    });

    // The columns grow from the west to the east, back row first.
    const tallest = wide ? H * 0.34 : tall ? H * 0.23 : 210;
    const tops: { c: Cell; x: number; y: number; e: number }[] = [];
    for (const c of cells) {
      const [x, y, s] = at(c.x, c.y);
      const e = out(t, 0.5 + ((c.x - lx) / lw) * 1.1, 0.7);
      if (e <= 0) continue;
      const r = R * k * s * 0.86;
      const h = (12 + tallest * Math.pow(c.n / most, 0.62)) * e;
      const col = tint[c.top];
      const breathe = 0.86 + 0.14 * Math.sin(t * 1.8 + c.x * 0.05);
      g.save();
      g.globalCompositeOperation = "lighter";
      glow(g, x, y, r * 4.4, col, 0.3 * e * breathe);
      g.restore();
      const w2 = r * Math.cos(Math.PI / 6);
      const side = (
        x0: number,
        x1: number,
        y0: number,
        y1: number,
        from: string,
        to: string,
      ) => {
        const q = g.createLinearGradient(0, y - h, 0, y + r * SQ);
        q.addColorStop(0, from);
        q.addColorStop(1, to);
        g.fillStyle = q;
        g.beginPath();
        g.moveTo(x0, y + y0);
        g.lineTo(x1, y + y1);
        g.lineTo(x1, y + y1 - h);
        g.lineTo(x0, y + y0 - h);
        g.fill();
      };
      const lo = r * SQ;
      const half = lo / 2;
      side(
        x - w2,
        x,
        half,
        lo,
        alpha(mixHex(col, "#000000", 0.12), 0.95),
        alpha(mixHex(col, "#02040a", 0.72), 0.94),
      );
      side(
        x,
        x + w2,
        lo,
        half,
        alpha(mixHex(col, "#000000", 0.42), 0.95),
        alpha(mixHex(col, "#02040a", 0.86), 0.94),
      );
      hexPath(g, x, y - h, r, SQ);
      g.fillStyle = mixHex(col, "#ffffff", 0.3 + 0.18 * breathe);
      g.fill();
      g.lineWidth = 1.4;
      g.strokeStyle = "rgba(255,255,255,.85)";
      g.stroke();
      tops.push({ c, x, y: y - h, e });
    }

    // The three busiest cells are named; flags keep clear of each other.
    const taken: { x: number; y: number; w: number; h: number }[] = [];
    [...tops]
      .sort((a, b) => b.c.n - a.c.n)
      .filter(
        (v, i, all) => all.findIndex((o) => o.c.where === v.c.where) === i,
      )
      .slice(0, 3)
      .forEach((v, i) => {
        const e = out(t, 2 + i * 0.16, 0.45);
        if (e <= 0) return;
        const name = v.c.where;
        g.font = face(p, 700)(30);
        const tw = Math.max(g.measureText(name).width, 130) + 32;
        const th = 76;
        let bx = Math.min(
          W - tw - 16,
          Math.max(wide ? W * 0.36 : 16, v.x - tw / 2),
        );
        let by = v.y - 44 - th;
        for (let n = 0; n < 14; n++) {
          const hit = taken.find(
            (o) =>
              bx < o.x + o.w + 10 &&
              bx + tw + 10 > o.x &&
              by < o.y + o.h + 8 &&
              by + th + 8 > o.y,
          );
          if (!hit) break;
          by = hit.y - th - 10;
          if (by < area.y - 90) {
            by = v.y - 44 - th;
            bx =
              hit.x + hit.w + 12 + tw < W
                ? hit.x + hit.w + 12
                : hit.x - tw - 12;
          }
        }
        taken.push({ x: bx, y: by, w: tw, h: th });
        const col = tint[v.c.top];
        g.save();
        g.globalAlpha = e;
        g.strokeStyle = "rgba(255,255,255,.8)";
        g.lineWidth = 2;
        g.beginPath();
        g.moveTo(v.x, v.y);
        g.lineTo(Math.min(bx + tw - 12, Math.max(bx + 12, v.x)), by + th);
        g.stroke();
        g.beginPath();
        g.roundRect(bx, by, tw, th, 12);
        g.fillStyle = "rgba(5,8,16,.93)";
        g.fill();
        g.strokeStyle = col;
        g.stroke();
        say(p, name, bx + 16, by + 32, { size: 30, weight: 700 });
        say(
          p,
          `${v.c.n} ${v.c.n === 1 ? "report" : "reports"}`,
          bx + 16,
          by + 61,
          { size: 25, weight: 700, color: alpha(p.ink, 0.8) },
        );
        g.restore();
      });

    lay(p, "veil", "", (q) => {
      shade(q, { x: 0, y: H * 0.78, w: W, h: H * 0.22 }, [
        [0, "rgba(2,3,8,0)"],
        [1, "rgba(2,3,8,.92)"],
      ]);
      vignette(q, W, H, 0.4);
    });

    const hw = wide ? W * 0.33 : W - M * 2;
    const y = heading(p, {
      kick,
      lines: wide
        ? [
            `${Math.round(reps.length * soft(t, 0.3, 1.5)).toLocaleString("en-US")}`,
            "STORM REPORTS",
          ]
        : [
            `${Math.round(reps.length * soft(t, 0.3, 1.5)).toLocaleString("en-US")} STORM REPORTS`,
          ],
      x: M,
      y: 92,
      w: hw,
      max: wide ? 250 : 190,
      accent: gold,
    });
    if (count.lead) {
      const txt = `${leadName} leads with ${count.lead[1].toLocaleString("en-US")}`;
      const s = fit(g, txt, face(p, 700), hw, 52);
      say(p, txt, M, y + s, {
        size: s,
        weight: 700,
        color: alpha(p.ink, 0.85),
        a: soft(t, 0.7, 0.5),
      });
    }

    // The counts are the key: each kind with its own color.
    const kw = wide ? hw : (W - M * 2 - 32) / 3;
    HAZ.forEach(([key, one, many], i) => {
      const e = out(t, 1.5 + i * 0.12, 0.5);
      if (e <= 0) return;
      const n = count.by[key];
      const x = wide ? M : M + i * (kw + 16);
      const yy = wide ? y + 110 + i * 134 : H - (tall ? 256 : 222);
      g.save();
      g.globalAlpha = e;
      g.translate(0, (1 - e) * 30);
      g.beginPath();
      g.roundRect(x, yy, kw, 118, 16);
      g.fillStyle = "rgba(7,11,22,.88)";
      g.fill();
      g.lineWidth = 2;
      g.strokeStyle = alpha(tint[key], n ? 0.8 : 0.25);
      g.stroke();
      hexPath(g, x + 48, yy + 60, 25, 1);
      g.fillStyle = n ? tint[key] : alpha(tint[key], 0.28);
      g.fill();
      const v = Math.round(n * line(t, 1.5, 0.8)).toLocaleString("en-US");
      say(p, v, x + 90, yy + 64, { size: fit(g, v, face(p), kw - 106, 64) });
      tagline(p, n === 1 ? one : many, x + 90, yy + 98, { size: 19 });
      g.restore();
    });
  };

  return (
    <Poster
      ready={!!land && !!data && reps.length > 0}
      draw={draw}
      settle={2.9}
      words={{
        kick,
        title: `${reps.length.toLocaleString("en-US")} storm reports`,
        sub: count.lead ? `${leadName} leads with ${count.lead[1]}.` : "",
        lines: HAZ.map(
          ([k2, one, many]) =>
            `${count.by[k2]} ${count.by[k2] === 1 ? one : many}`,
        ),
      }}
      empty={
        (data && !reps.length) || (failed && !data) ? (
          <>
            <b>
              {data ? "A quiet stretch" : "The storm reports aren’t answering"}
            </b>
            <span>
              {data
                ? `No tornado, hail or wind reports: ${when.toLowerCase()}. Pick another day in the options.`
                : "Try again in a minute."}
            </span>
          </>
        ) : undefined
      }
    />
  );
}
