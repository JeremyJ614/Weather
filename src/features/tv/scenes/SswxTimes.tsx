"use client";

import { useEffect, useRef } from "react";
import { pick } from "@/lib/colors/pick";
import { SPC_PALETTES } from "@/lib/colors/spc";
import type { Edition, Sections, Story } from "@/lib/times/check";
import { tvc } from "@/lib/tv/colors";
import { useColors, useFeed, useMapScene, useScene } from "../core";
import { drawAreas } from "./Spc";
import { Hud, alpha, rr, useClipLoop, type HudCtx } from "./video/clip";
import {
  glass,
  motes,
  pop,
  riseText,
  seeded,
  smooth,
  sweep,
} from "./video/wow";

/**
 * The SSWX Times, the daily severe weather bulletin (owner W12F, 2026-12-21: scrapped and
 * redone as a virtual newsletter for socials). Yesterday's severe weather as a run of pages over
 * the live map: a cover with the headline and the day's numbers, the Storm Desk replaying every
 * storm report through the day, the Warning Board, the paper's stories one page each, the Record
 * Book, today's outlook with SPC's risk on the map, and a sign off. Pages with nothing to say are
 * left out; every page, the camera and the report replay run on the clip clock and the speed
 * option.
 */

type Page =
  | { k: "cover" }
  | { k: "storms" }
  | { k: "warn" }
  | { k: "story"; s: Story; i: number }
  | { k: "records" }
  | { k: "outlook" }
  | { k: "end" };
const LEN: Record<Page["k"], number> = {
  cover: 7,
  storms: 8,
  warn: 5.5,
  story: 7,
  records: 6.5,
  outlook: 6,
  end: 4.5,
};
const IN = 0.55;
const OUT = 0.45;
/** The longest bulletin (every page, three stories), for the clip length. */
export const timesLength = (stories: number) =>
  LEN.cover +
  LEN.storms +
  LEN.warn +
  stories * LEN.story +
  LEN.records +
  LEN.outlook +
  LEN.end;

const RISKS = ["TSTM", "MRGL", "SLGT", "ENH", "MDT", "HIGH"];
const RISK_NAME: Record<string, string> = {
  TSTM: "General Thunder",
  MRGL: "Level 1 · Marginal",
  SLGT: "Level 2 · Slight",
  ENH: "Level 3 · Enhanced",
  MDT: "Level 4 · Moderate",
  HIGH: "Level 5 · High",
};
const RISK_LINE: Record<string, string> = {
  TSTM: "Thunderstorms are possible, but severe ones are not expected.",
  MRGL: "Isolated severe storms are possible.",
  SLGT: "Scattered severe storms are possible.",
  ENH: "Numerous severe storms are possible.",
  MDT: "Widespread severe storms are likely.",
  HIGH: "A widespread severe weather outbreak is expected.",
};
const REC_KEY: Record<string, [string, string]> = {
  "Record high": ["tv:rec:high", "#ff7a3d"],
  "Record warm low": ["tv:rec:warmLow", "#ffb347"],
  "Record low": ["tv:rec:low", "#7cc4ff"],
  "Record cold high": ["tv:rec:coldHigh", "#9ab8ff"],
  "Record rainfall": ["tv:rec:rain", "#4cc9f0"],
  "Record snowfall": ["tv:rec:snow", "#e6f0ff"],
};
const US: [number, number, number, number] = [-124.8, 24.4, -66.9, 49.4];
const clamp = (v: number) => Math.max(0, Math.min(1, v));
const fmt = (n: number) => Math.round(n).toLocaleString("en-US");

function lines(
  g: CanvasRenderingContext2D,
  txt: string,
  maxW: number,
  first = maxW,
) {
  const out: string[] = [];
  let line = "";
  for (const w of txt.split(/\s+/)) {
    const t = line ? `${line} ${w}` : w;
    if (g.measureText(t).width > (out.length ? maxW : first) && line) {
      out.push(line);
      line = w;
    } else line = t;
  }
  if (line) out.push(line);
  return out;
}

function pagesFor(e: Edition, stories: number): Page[] {
  const x: Partial<Sections> = e.x ?? {};
  const p: Page[] = [{ k: "cover" }, { k: "storms" }];
  if (x.warn && x.warn.TO + x.warn.SV + x.warn.FF > 0) p.push({ k: "warn" });
  e.stories.slice(0, stories).forEach((s, i) => p.push({ k: "story", s, i }));
  if ((x.records?.length ?? 0) || x.hot?.length || x.cold?.length)
    p.push({ k: "records" });
  if (x.risk) p.push({ k: "outlook" });
  p.push({ k: "end" });
  return p;
}

export default function SswxTimes() {
  const ctx = useScene();
  const colors = useColors();
  const sp = Math.max(0.5, Number(ctx.opt.speed ?? 1) || 1);
  const nStories = Math.max(0, Math.min(3, Number(ctx.opt.stories ?? 3)));
  const { data } = useFeed<Edition>("/api/tv/times", 1_800_000);
  const { data: spc } = useFeed<{ data: object }>(
    "/api/tv/spc?day=1&hazard=cat&intensity=0&prob=0",
    600_000,
  );
  const gold = tvc(colors, "tv:gold");
  const KC = [
    tvc(colors, "tv:vr:tornado"),
    tvc(colors, "tv:vr:wind"),
    tvc(colors, "tv:vr:hail"),
  ];
  const flood = tvc(colors, "tv:vr:flood");
  const catC = SPC_PALETTES.cat.map((l, i) =>
    pick(colors, `spc:cat:${i}`, l.color),
  );
  const pages = data ? pagesFor(data, nStories) : [];
  const starts = pages.reduce<number[]>((a, p, i) => {
    a.push(i ? a[i - 1] + LEN[pages[i - 1].k] : 0);
    return a;
  }, []);
  const total = pages.length ? starts.at(-1)! + LEN.end : 0;
  const cams = useRef<{ wide: object; storm: object } | null>(null);
  const tNow = useRef(0);
  const shown = useRef<string>("");

  useMapScene(
    (kit) => {
      if (!data) return;
      if (spc)
        drawAreas(
          kit,
          "tt-spc",
          spc.data,
          "low",
          true,
          tvc(colors, "tv:spc:tstm"),
        );
      const side = ctx.portrait
        ? { top: 0.08, bottom: 0.56, left: 0.05, right: 0.05 }
        : { top: 0.1, bottom: 0.1, left: 0.48, right: 0.04 };
      const wide = { ...kit.fit(US, side), pitch: 0, bearing: 0 };
      const pts = data.x?.pts ?? [];
      let storm: object = wide;
      if (pts.length) {
        let b: [number, number, number, number] = [180, 90, -180, -90];
        for (const [lo, la] of pts)
          b = [
            Math.min(b[0], lo),
            Math.min(b[1], la),
            Math.max(b[2], lo),
            Math.max(b[3], la),
          ];
        // Never closer than about six degrees across.
        const cx = (b[0] + b[2]) / 2;
        const cy = (b[1] + b[3]) / 2;
        const hw = Math.max(3.5, (b[2] - b[0]) / 2 + 1);
        const hh = Math.max(2.2, (b[3] - b[1]) / 2 + 0.8);
        const f = kit.fit([cx - hw, cy - hh, cx + hw, cy + hh], side);
        storm = {
          ...f,
          zoom: Math.min(f.zoom, 6.5),
          pitch: ctx.tier === "low" ? 0 : 34,
          bearing: -8,
        };
      }
      cams.current = { wide, storm };
      kit.shot(wide as never);
      shown.current = "";
      ctx.done();
      return () => {
        cams.current = null;
      };
    },
    [data, spc, colors],
  );
  useEffect(() => {
    if (!data) return;
    ctx.title({
      kick: "The SSWX Times",
      title: "Daily|Bulletin",
      sub: data.headline,
    });
    // ctx.title is stable for this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  const pageAt = (t: number) => {
    let i = 0;
    while (i + 1 < pages.length && t >= starts[i + 1]) i++;
    return i;
  };

  useClipLoop((sec) => {
    const t = Math.min(total, sec / sp);
    tNow.current = t;
    const m = ctx.map as unknown as {
      jumpTo: (o: object) => void;
      getStyle: () => { layers?: { id: string }[] };
      setLayoutProperty: (id: string, k: string, v: string) => void;
    } | null;
    const C = cams.current;
    if (!m || !C || ctx.editing || !pages.length) return;
    const i = pageAt(t);
    const kind = pages[i].k;
    // SPC's risk shows only on the outlook page.
    const want = kind === "outlook" ? "visible" : "none";
    if (shown.current !== want) {
      for (const l of m.getStyle().layers ?? [])
        if (l.id.startsWith("tt-spc"))
          m.setLayoutProperty(l.id, "visibility", want);
      shown.current = want;
    }
    if (ctx.calm) return m.jumpTo(C.wide);
    const W = C.wide as { center: [number, number]; zoom: number };
    const S = C.storm as {
      center: [number, number];
      zoom: number;
      pitch: number;
      bearing: number;
    };
    const lt = t - starts[i];
    let k = 0;
    if (kind === "storms")
      k = smooth(lt / 1.6) * (1 - smooth((lt - LEN.storms + 0.9) / 1.1));
    const drift = t * 0.6;
    m.jumpTo({
      center: [
        W.center[0] + (S.center[0] - W.center[0]) * k,
        W.center[1] + (S.center[1] - W.center[1]) * k,
      ],
      zoom: W.zoom + (S.zoom - W.zoom) * k + 0.004 * lt,
      pitch: (S.pitch ?? 0) * k,
      bearing: (S.bearing ?? 0) * k + Math.sin(drift / 9) * 2,
    });
  }, !!data);

  const draw = (h0: HudCtx) => {
    // Type sized for a phone feed: bigger than the TV's base unit.
    const h: HudCtx = { ...h0, u: h0.u * (h0.portrait ? 1.45 : 1.2) };
    if (!data || !pages.length) return;
    const { g, w, u } = h;
    const H = h.h;
    const t = tNow.current;
    const i = pageAt(t);
    const pg = pages[i];
    const lt = t - starts[i];
    const len = LEN[pg.k];
    const kin = smooth(lt / IN);
    const kout =
      i === pages.length - 1 ? 1 : 1 - smooth((lt - len + OUT) / OUT);
    const vis = kin * kout;
    const x = data.x ?? ({} as Partial<Sections>);
    const pts = x.pts ?? [];
    const m = ctx.map as unknown as {
      project: (l: [number, number]) => { x: number; y: number };
    } | null;
    const date = new Date(`${data.day}T12:00:00Z`)
      .toLocaleDateString("en-US", {
        weekday: "short",
        month: "short",
        day: "numeric",
        year: "numeric",
        timeZone: "UTC",
      })
      .toUpperCase();

    // A darker ground behind the pages, lifted on the map pages.
    const mapPage = pg.k === "storms" || pg.k === "outlook";
    g.fillStyle = `rgba(2,4,10,${mapPage ? 0.18 : 0.42})`;
    g.fillRect(0, 0, w, H);
    motes(h, gold, { n: ctx.tier === "low" ? 18 : 40, a: 0.18 });

    // Report spots: twinkling on the cover, replayed through the day on the Storm Desk.
    if (m && pts.length && (pg.k === "cover" || pg.k === "storms")) {
      const clock = pg.k === "storms" ? clamp((lt - 1.2) / 4.6) * 1440 : 1440;
      const fade = pg.k === "cover" ? 0.55 : 1;
      g.save();
      for (let n = 0; n < pts.length; n++) {
        const [lo, la, kd, min] = pts[n];
        if (min > clock) continue;
        const p = m.project([lo, la]);
        if (p.x < -20 || p.y < -20 || p.x > w + 20 || p.y > H + 20) continue;
        const age = pg.k === "storms" ? clamp((clock - min) / 120) : 1;
        const r =
          (kd === 0 ? 7 : 4.6) * u * (age < 1 ? 1 + (1 - age) * 1.6 : 1);
        const tw = pg.k === "cover" ? 0.6 + 0.4 * Math.sin(t * 3 + n) : 1;
        g.globalAlpha = vis * fade * tw;
        if (age < 1) {
          g.beginPath();
          g.arc(p.x, p.y, r * (1 + (1 - age) * 3), 0, Math.PI * 2);
          g.strokeStyle = alpha(KC[kd], (1 - age) * 0.8);
          g.lineWidth = 2 * u;
          g.stroke();
        }
        g.beginPath();
        g.arc(p.x, p.y, r, 0, Math.PI * 2);
        g.fillStyle = KC[kd];
        g.shadowColor = KC[kd];
        g.shadowBlur = kd === 0 ? 14 * u : 6 * u;
        g.fill();
      }
      g.restore();
    }

    // The page itself.
    const sheet = h.portrait
      ? { x: 28 * u, y: H * 0.42, w: w - 56 * u, h: H * 0.53 }
      : { x: 44 * u, y: 44 * u, w: Math.min(w * 0.44, 820 * u), h: H - 88 * u };
    g.save();
    g.globalAlpha = vis;
    g.translate((1 - kin) * 60 * u - (1 - kout) * 40 * u, 0);
    if (pg.k === "cover") cover(h);
    else if (pg.k === "end") signOff(h, lt);
    else {
      glass(h, sheet.x, sheet.y, sheet.w, sheet.h, {
        edge: gold,
        r: 28,
        a: 0.9,
        glow: 14,
      });
      masthead(h, sheet, i);
      const body = {
        x: sheet.x + 32 * u,
        y: sheet.y + 112 * u,
        w: sheet.w - 64 * u,
        h: sheet.h - 140 * u,
      };
      if (pg.k === "storms") storms(h, body, lt);
      else if (pg.k === "warn") warnings(h, body, lt);
      else if (pg.k === "story") story(h, body, lt, pg.s, pg.i);
      else if (pg.k === "records") records(h, body, lt);
      else if (pg.k === "outlook") outlook(h, body, lt);
      sweep(h, sheet.x, sheet.y, sheet.w, sheet.h, (lt - 0.2) / 1.2, {
        color: gold,
        a: 0.12,
        r: 28,
      });
    }
    g.restore();

    // Page dots, always.
    const dw = 22 * u;
    const dx0 = w / 2 - ((pages.length - 1) * dw) / 2;
    const dy = H - 22 * u;
    pages.forEach((_, n) => {
      g.beginPath();
      g.arc(dx0 + n * dw, dy, (n === i ? 5 : 3.4) * u, 0, Math.PI * 2);
      g.fillStyle = n === i ? gold : alpha("#ffffff", n < i ? 0.6 : 0.25);
      g.fill();
    });

    function label(
      txt: string,
      x0: number,
      y0: number,
      c = gold,
      size = 14,
      align: CanvasTextAlign = "left",
    ) {
      g.font = `700 ${size * u}px ${h.font.mono}`;
      g.letterSpacing = `${size * 0.18 * u}px`;
      g.textAlign = align;
      g.fillStyle = c;
      g.fillText(txt, x0, y0);
      g.letterSpacing = "0px";
    }

    function masthead(hc: HudCtx, s: typeof sheet, n: number) {
      g.textAlign = "left";
      g.font = `800 ${34 * u}px ${hc.font.display}`;
      g.fillStyle = "#ffffff";
      g.fillText("THE SSWX TIMES", s.x + 32 * u, s.y + 54 * u);
      label(
        `PAGE ${n + 1} OF ${pages.length}`,
        s.x + s.w - 32 * u,
        s.y + 50 * u,
        alpha("#ffffff", 0.7),
        12,
        "right",
      );
      g.fillStyle = gold;
      g.fillRect(s.x + 32 * u, s.y + 70 * u, s.w - 64 * u, 2 * u);
      g.fillStyle = alpha(gold, 0.4);
      g.fillRect(s.x + 32 * u, s.y + 75 * u, s.w - 64 * u, 1 * u);
      label(
        `DAILY SEVERE WEATHER BULLETIN · NO. ${data!.no} · ${date}`,
        s.x + 32 * u,
        s.y + 96 * u,
        alpha("#ffffff", 0.62),
        11,
      );
    }

    function heading(
      b: { x: number; y: number; w: number },
      tag: string,
      title: string,
      lt0: number,
      c = gold,
    ) {
      label(tag, b.x, b.y + 14 * u, c, 14);
      g.font = `800 ${46 * u}px ${h.font.display}`;
      const ls = lines(g, title, b.w).slice(0, 2);
      ls.forEach((ln, q) =>
        riseText(
          h,
          ln,
          b.x,
          b.y + 62 * u + q * 50 * u,
          clamp((lt0 - 0.3 - q * 0.15) / 0.7),
          {
            size: 46,
            color: "#ffffff",
          },
        ),
      );
      return b.y + 40 * u + ls.length * 50 * u;
    }

    function cover(hc: HudCtx) {
      const cx = hc.portrait ? w / 2 : w * 0.5;
      const top = hc.portrait ? H * 0.12 : H * 0.12;
      const k = smooth(lt / 0.9);
      // The nameplate.
      g.textAlign = "center";
      label(
        `DAILY SEVERE WEATHER BULLETIN · NO. ${data!.no}`,
        cx,
        top,
        gold,
        hc.portrait ? 13 : 16,
        "center",
      );
      riseText(
        hc,
        "THE SSWX TIMES",
        cx,
        top + (hc.portrait ? 88 : 118) * u,
        clamp(lt / 0.9),
        {
          size: hc.portrait ? 92 : 132,
          color: "#ffffff",
          align: "center",
          glow: gold,
        },
      );
      const rw = Math.min(w - 80 * u, 1100 * u) * k;
      g.fillStyle = gold;
      g.fillRect(cx - rw / 2, top + (hc.portrait ? 112 : 146) * u, rw, 3 * u);
      label(
        date,
        cx,
        top + (hc.portrait ? 142 : 180) * u,
        alpha("#ffffff", 0.8),
        14,
        "center",
      );
      // Headline and deck.
      const hy = top + (hc.portrait ? 230 : 270) * u;
      const hs = hc.portrait ? 54 : 64;
      g.font = `800 ${hs * u}px ${hc.font.display}`;
      const hl = lines(
        g,
        data!.headline.toUpperCase(),
        Math.min(w - 80 * u, 1300 * u),
      ).slice(0, 3);
      hl.forEach((ln, q) =>
        riseText(
          hc,
          ln,
          cx,
          hy + q * (hs + 8) * u,
          clamp((lt - 1 - q * 0.2) / 0.8),
          {
            size: hs,
            color: q ? "#ffffff" : gold,
            align: "center",
          },
        ),
      );
      const dyk = hy + hl.length * (hs + 8) * u + 4 * u;
      g.globalAlpha = vis * clamp((lt - 1.8) / 0.6);
      g.font = `500 ${(hc.portrait ? 22 : 24) * u}px ${hc.font.body}`;
      g.fillStyle = alpha("#ffffff", 0.86);
      lines(g, data!.deck, Math.min(w - 100 * u, 1100 * u))
        .slice(0, 3)
        .forEach((ln, q) => g.fillText(ln, cx, dyk + q * 32 * u));
      g.globalAlpha = vis;
      // The day in numbers.
      const tiles: [string, number, string][] = [];
      const r = x.reports;
      if (r) tiles.push(["STORM REPORTS", r.torn + r.hail + r.wind, gold]);
      if (r && r.torn) tiles.push(["TORNADO REPORTS", r.torn, KC[0]]);
      if (x.warn)
        tiles.push(["WARNINGS", x.warn.TO + x.warn.SV + x.warn.FF, flood]);
      if (x.recordCount)
        tiles.push(["RECORDS", x.recordCount, tvc(colors, "tv:rec:high")]);
      const tl = tiles.slice(0, 3);
      if (!tl.length) return;
      const tw = Math.min(
        300 * u,
        (w - 80 * u - (tl.length - 1) * 20 * u) / tl.length,
      );
      const th = 150 * u;
      const ty = hc.portrait ? H * 0.74 : H - th - 70 * u;
      const tx0 = cx - (tl.length * tw + (tl.length - 1) * 20 * u) / 2;
      tl.forEach(([lab, v, c], q) => {
        const e = clamp((lt - 2.2 - q * 0.25) / 0.6);
        g.save();
        g.globalAlpha = vis * e;
        g.translate(0, (1 - pop(e)) * 24 * u);
        const x0 = tx0 + q * (tw + 20 * u);
        glass(hc, x0, ty, tw, th, { edge: c, r: 22, a: 0.86, glow: 12 });
        g.textAlign = "center";
        g.font = `800 ${70 * u}px ${hc.font.display}`;
        g.fillStyle = "#ffffff";
        g.shadowColor = c;
        g.shadowBlur = 18 * u;
        g.fillText(
          fmt(v * smooth(clamp((lt - 2.3 - q * 0.25) / 1.1))),
          x0 + tw / 2,
          ty + 88 * u,
        );
        g.shadowBlur = 0;
        label(lab, x0 + tw / 2, ty + 124 * u, c, 13, "center");
        g.restore();
      });
    }

    function storms(
      hc: HudCtx,
      b: { x: number; y: number; w: number; h: number },
      lt0: number,
    ) {
      const r = x.reports ?? { torn: 0, hail: 0, wind: 0 };
      const tot = r.torn + r.hail + r.wind;
      let y = heading(
        b,
        "STORM DESK",
        tot ? `${fmt(tot)} storm reports` : "A quiet day for severe storms",
        lt0,
      );
      if (!tot) {
        g.font = `500 ${22 * u}px ${hc.font.body}`;
        g.fillStyle = alpha("#ffffff", 0.85);
        g.textAlign = "left";
        lines(
          g,
          "No tornado, hail or damaging wind reports came in across the country. A calm day on the storm front.",
          b.w,
        )
          .slice(0, 4)
          .forEach((ln, q) => g.fillText(ln, b.x, y + 30 * u + q * 30 * u));
        return;
      }
      // Counters by kind.
      y += 20 * u;
      const cw = (b.w - 24 * u) / 3;
      (
        [
          ["TORNADO", r.torn],
          ["WIND", r.wind],
          ["HAIL", r.hail],
        ] as const
      ).forEach(([lab, v], q) => {
        const x0 = b.x + q * (cw + 12 * u);
        rr(g, x0, y, cw, 112 * u, 18 * u);
        g.fillStyle = alpha(KC[q], 0.12);
        g.fill();
        g.strokeStyle = alpha(KC[q], 0.8);
        g.lineWidth = 2 * u;
        g.stroke();
        g.textAlign = "center";
        g.font = `800 ${54 * u}px ${hc.font.display}`;
        g.fillStyle = "#ffffff";
        g.fillText(
          fmt(v * smooth(clamp((lt0 - 0.8) / 1.4))),
          x0 + cw / 2,
          y + 66 * u,
        );
        label(lab, x0 + cw / 2, y + 94 * u, KC[q], 12, "center");
      });
      y += 140 * u;
      // The busiest states.
      const st = (x.states ?? []).slice(0, 5);
      if (st.length) {
        label("BUSIEST STATES", b.x, y, alpha("#ffffff", 0.7), 12);
        y += 16 * u;
        const top = st[0][1];
        st.forEach(([s, n], q) => {
          const e = smooth(clamp((lt0 - 1.6 - q * 0.15) / 0.8));
          g.textAlign = "left";
          g.font = `800 ${22 * u}px ${hc.font.display}`;
          g.fillStyle = "#ffffff";
          g.fillText(s, b.x, y + 22 * u + q * 34 * u);
          rr(
            g,
            b.x + 50 * u,
            y + 8 * u + q * 34 * u,
            (b.w - 120 * u) * (n / top) * e,
            16 * u,
            8 * u,
          );
          g.fillStyle = alpha(gold, 0.85);
          g.fill();
          g.textAlign = "right";
          g.fillStyle = "#ffffff";
          g.fillText(String(n), b.x + b.w, y + 22 * u + q * 34 * u);
        });
        y += st.length * 34 * u + 18 * u;
      }
      // The biggest hail and gust.
      const calls: [string, string, string, string][] = [];
      if (x.hail)
        calls.push(["LARGEST HAIL", `${x.hail.in}"`, x.hail.where, KC[2]]);
      if (x.gust)
        calls.push([
          "TOP STORM GUST",
          `${x.gust.mph} mph`,
          x.gust.where,
          KC[1],
        ]);
      const room = b.y + b.h - y;
      calls
        .slice(0, room > 150 * u ? 2 : room > 80 * u ? 1 : 0)
        .forEach(([lab, v, wh, c], q) => {
          const e = clamp((lt0 - 2.6 - q * 0.3) / 0.6);
          g.globalAlpha = vis * e;
          const yy = y + q * 74 * u;
          g.fillStyle = c;
          g.fillRect(b.x, yy, 4 * u, 60 * u);
          label(lab, b.x + 18 * u, yy + 16 * u, c, 12);
          g.textAlign = "left";
          g.font = `800 ${30 * u}px ${hc.font.display}`;
          g.fillStyle = "#ffffff";
          g.fillText(v, b.x + 18 * u, yy + 50 * u);
          const vw = g.measureText(v).width;
          g.font = `500 ${18 * u}px ${hc.font.body}`;
          g.fillStyle = alpha("#ffffff", 0.8);
          g.fillText(wh, b.x + 34 * u + vw, yy + 48 * u);
          g.globalAlpha = vis;
        });
      // The replay clock, on the map side.
      const clock = clamp((lt0 - 1.2) / 4.6);
      const at = new Date(Date.parse(`${data!.day}T12:00:00Z`) + clock * 864e5);
      const txt = `REPORTS THROUGH ${at.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "America/Chicago" }).toUpperCase()} CT`;
      g.font = `700 ${14 * u}px ${hc.font.mono}`;
      const cwid = g.measureText(txt).width * 1.18 + 130 * u;
      const cxr = hc.portrait ? w / 2 - cwid / 2 : w - cwid - 40 * u;
      const cyr = hc.portrait ? 40 * u : 44 * u;
      glass(hc, cxr, cyr, cwid, 46 * u, { edge: gold, r: 23, a: 0.85 });
      label(txt, cxr + 24 * u, cyr + 29 * u, "#ffffff", 14);
      rr(g, cxr + cwid - 84 * u, cyr + 19 * u, 60 * u, 8 * u, 4 * u);
      g.fillStyle = alpha("#ffffff", 0.15);
      g.fill();
      rr(g, cxr + cwid - 84 * u, cyr + 19 * u, 60 * u * clock, 8 * u, 4 * u);
      g.fillStyle = gold;
      g.fill();
    }

    function warnings(
      hc: HudCtx,
      b: { x: number; y: number; w: number; h: number },
      lt0: number,
    ) {
      const wr = x.warn!;
      const tot = wr.TO + wr.SV + wr.FF;
      let y = heading(
        b,
        "THE WARNING BOARD",
        `${fmt(tot)} warnings went out`,
        lt0,
      );
      y += 24 * u;
      const rows: [string, number, string][] = [
        ["TORNADO", wr.TO, KC[0]],
        ["SEVERE THUNDERSTORM", wr.SV, gold],
        ["FLASH FLOOD", wr.FF, flood],
      ];
      const rh = Math.min(110 * u, (b.y + b.h - y - 70 * u) / 3);
      rows.forEach(([lab, v, c], q) => {
        const e = smooth(clamp((lt0 - 0.8 - q * 0.25) / 0.7));
        g.save();
        g.globalAlpha = vis * e;
        g.translate((1 - e) * 30 * u, 0);
        const yy = y + q * (rh + 12 * u);
        rr(g, b.x, yy, b.w, rh, 18 * u);
        g.fillStyle = alpha(c, 0.1);
        g.fill();
        g.strokeStyle = alpha(c, 0.75);
        g.lineWidth = 2 * u;
        g.stroke();
        label(lab, b.x + 24 * u, yy + rh / 2 + 6 * u, c, 15);
        g.textAlign = "right";
        g.font = `800 ${Math.min(64, rh / u - 30) * u}px ${hc.font.display}`;
        g.fillStyle = "#ffffff";
        g.shadowColor = c;
        g.shadowBlur = 16 * u;
        g.fillText(
          fmt(v * smooth(clamp((lt0 - 1 - q * 0.25) / 1.2))),
          b.x + b.w - 24 * u,
          yy + rh / 2 + 20 * u,
        );
        g.restore();
      });
      // One bar of all three, in proportion.
      const by = y + 3 * (rh + 12 * u) + 14 * u;
      let bx = b.x;
      const e = smooth(clamp((lt0 - 1.8) / 1));
      rows.forEach(([, v, c]) => {
        const bw = (b.w * v * e) / Math.max(1, tot);
        g.fillStyle = c;
        g.fillRect(bx, by, bw, 14 * u);
        bx += bw;
      });
    }

    function story(
      hc: HudCtx,
      b: { x: number; y: number; w: number; h: number },
      lt0: number,
      s: Story,
      n: number,
    ) {
      let y = heading(
        b,
        `${(s.kicker || "Story").toUpperCase()} · STORY ${n + 1}`,
        s.title,
        lt0,
      );
      y += 34 * u;
      const size = hc.portrait ? 25 : 29;
      const lh = size * 1.5 * u;
      // A gold drop cap, then the story line by line.
      const body = s.body.trim();
      const cap = body[0];
      g.font = `800 ${lh * 2.6}px ${hc.font.display}`;
      const capW = g.measureText(cap).width + 12 * u;
      const e0 = clamp((lt0 - 0.8) / 0.5);
      g.globalAlpha = vis * e0;
      g.textAlign = "left";
      g.fillStyle = gold;
      g.shadowColor = gold;
      g.shadowBlur = 18 * u;
      g.fillText(cap, b.x, y + lh * 1.55);
      g.shadowBlur = 0;
      g.font = `500 ${size * u}px ${hc.font.body}`;
      const max = Math.floor((b.y + b.h - y) / lh);
      const ls: string[] = [];
      const rest = body.slice(1);
      const two = lines(g, rest, b.w - capW).slice(0, 2);
      ls.push(...two);
      const used = two.join(" ").length;
      ls.push(...lines(g, rest.slice(used).trim(), b.w));
      const shownN = Math.min(max, ls.length);
      ls.slice(0, shownN).forEach((ln, q) => {
        const e = clamp((lt0 - 0.9 - q * 0.22) / 0.45);
        g.globalAlpha = vis * e;
        g.fillStyle = alpha("#ffffff", 0.9);
        const last = q === shownN - 1 && shownN < ls.length;
        g.fillText(
          last ? `${ln}…` : ln,
          b.x + (q < 2 ? capW : 0),
          y + q * lh + (1 - e) * 8 * u,
        );
      });
      g.globalAlpha = vis;
    }

    function records(
      hc: HudCtx,
      b: { x: number; y: number; w: number; h: number },
      lt0: number,
    ) {
      const rs = x.records ?? [];
      let y = heading(
        b,
        "THE RECORD BOOK",
        x.recordCount
          ? `${x.recordCount} daily records set or tied`
          : "Hot and cold corners",
        lt0,
      );
      y += 22 * u;
      const rowH = 52 * u;
      const room = Math.floor((b.y + b.h - y) / rowH);
      const extra: [string, string, string, string][] = [];
      if (x.hot?.[0])
        extra.push([
          "WARMEST NOW",
          `${x.hot[0].v}°`,
          x.hot[0].where,
          tvc(colors, "tv:rec:high"),
        ]);
      if (x.cold?.[0])
        extra.push([
          "COLDEST NOW",
          `${x.cold[0].v}°`,
          x.cold[0].where,
          tvc(colors, "tv:rec:low"),
        ]);
      const rows: [string, string, string, string][] = [
        ...rs.map((r) => {
          const [key, def] = REC_KEY[r.label] ?? ["tv:rec:high", "#ff7a3d"];
          return [
            r.label.toUpperCase(),
            r.value,
            r.where,
            pick(colors, key, def),
          ] as [string, string, string, string];
        }),
      ].slice(0, Math.max(0, room - extra.length));
      [...rows, ...extra].forEach(([lab, v, wh, c], q) => {
        const e = smooth(clamp((lt0 - 0.8 - q * 0.18) / 0.5));
        g.save();
        g.globalAlpha = vis * e;
        g.translate((1 - e) * 40 * u, 0);
        const yy = y + q * rowH;
        g.fillStyle = alpha("#ffffff", q % 2 ? 0.03 : 0.07);
        g.fillRect(b.x, yy, b.w, rowH - 6 * u);
        g.fillStyle = c;
        g.fillRect(b.x, yy, 4 * u, rowH - 6 * u);
        label(lab, b.x + 18 * u, yy + 19 * u, c, 11);
        g.textAlign = "left";
        g.font = `600 ${19 * u}px ${hc.font.body}`;
        g.fillStyle = "#ffffff";
        g.fillText(
          wh.length > 34 ? `${wh.slice(0, 33)}…` : wh,
          b.x + 18 * u,
          yy + 39 * u,
        );
        g.textAlign = "right";
        g.font = `800 ${32 * u}px ${hc.font.display}`;
        g.fillStyle = "#ffffff";
        g.shadowColor = c;
        g.shadowBlur = 12 * u;
        g.fillText(v, b.x + b.w - 16 * u, yy + 36 * u);
        g.restore();
      });
    }

    function outlook(
      hc: HudCtx,
      b: { x: number; y: number; w: number; h: number },
      lt0: number,
    ) {
      const r = x.risk!;
      const lv = RISKS.indexOf(r);
      const c = lv <= 0 ? tvc(colors, "tv:spc:tstm") : catC[lv];
      const lit = lv === 3 ? "#7b7bff" : c;
      let y = heading(b, "TODAY'S OUTLOOK", RISK_NAME[r], lt0, lit);
      y += 16 * u;
      g.font = `500 ${22 * u}px ${hc.font.body}`;
      g.fillStyle = alpha("#ffffff", 0.88);
      g.textAlign = "left";
      const ls = lines(
        g,
        `The Storm Prediction Center's outlook for today tops out here. ${RISK_LINE[r]}`,
        b.w,
      ).slice(0, 3);
      ls.forEach((ln, q) => g.fillText(ln, b.x, y + 10 * u + q * 30 * u));
      y += ls.length * 30 * u + 30 * u;
      // The ladder, lowest at the bottom.
      const rh = Math.min(44 * u, (b.y + b.h - y) / 6 - 6 * u);
      RISKS.forEach((k, q) => {
        const row = 5 - q;
        const yy = y + row * (rh + 6 * u);
        const on = q === lv;
        const e = smooth(clamp((lt0 - 0.9 - q * 0.12) / 0.5));
        const cc = q === 0 ? tvc(colors, "tv:spc:tstm") : catC[q];
        const bw = (b.w * 0.45 + (b.w * 0.55 * q) / 5) * e;
        rr(g, b.x, yy, bw, rh, rh / 2);
        g.fillStyle = alpha(cc, on ? 0.9 : 0.22);
        g.fill();
        if (on) {
          g.shadowColor = lit;
          g.shadowBlur = 22 * u * (0.7 + 0.3 * Math.sin(lt0 * 4));
          g.strokeStyle = "#ffffff";
          g.lineWidth = 2.5 * u;
          g.stroke();
          g.shadowBlur = 0;
        }
        label(
          (k === "TSTM"
            ? "THUNDER"
            : RISK_NAME[k].split("· ")[1]
          ).toUpperCase(),
          b.x + 18 * u,
          yy + rh / 2 + 5 * u,
          on
            ? q >= 3 || q === 0
              ? "#ffffff"
              : "#05080f"
            : alpha("#ffffff", 0.75),
          13,
        );
      });
    }

    function signOff(hc: HudCtx, lt0: number) {
      const bw = Math.min(w - 48 * u, 900 * u);
      const bh = 320 * u;
      const bx = (w - bw) / 2;
      const by = (H - bh) / 2;
      glass(hc, bx, by, bw, bh, { edge: gold, glow: 36, r: 30, a: 0.92 });
      label("THAT'S THE BULLETIN", w / 2, by + 56 * u, gold, 16, "center");
      riseText(hc, "THE SSWX TIMES", w / 2, by + 150 * u, clamp(lt0 / 0.9), {
        size: hc.portrait ? 64 : 92,
        color: "#ffffff",
        align: "center",
        glow: gold,
      });
      g.textAlign = "center";
      g.font = `600 ${24 * u}px ${hc.font.body}`;
      g.fillStyle = alpha("#ffffff", 0.88);
      g.fillText(
        "Live maps, warnings and the full edition every morning",
        w / 2,
        by + 212 * u,
      );
      label("WEATHER.SSWX.SPACE", w / 2, by + 268 * u, gold, 18, "center");
      sweep(hc, bx, by, bw, bh, (lt0 - 0.8) / 1.4, {
        color: gold,
        a: 0.22,
        r: 30,
      });
      // A few sparks of the day's report colors.
      const rnd = seeded(data!.no);
      for (let q = 0; q < 14; q++) {
        const a = rnd() * Math.PI * 2;
        const d = (bw / 2 + 30 * u) * (0.7 + 0.5 * rnd());
        const ph = (lt0 * 0.3 + rnd()) % 1;
        g.globalAlpha = vis * (1 - ph) * 0.8;
        g.beginPath();
        g.arc(
          w / 2 + Math.cos(a) * d * (0.8 + ph * 0.3),
          H / 2 + Math.sin(a) * d * 0.45,
          (3 + 3 * rnd()) * u,
          0,
          Math.PI * 2,
        );
        g.fillStyle = KC[q % 3];
        g.fill();
      }
      g.globalAlpha = vis;
    }
  };

  if (!data) return null;
  return <Hud draw={draw} />;
}
