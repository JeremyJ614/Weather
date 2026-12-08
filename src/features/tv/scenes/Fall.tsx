"use client";

import { useEffect, useMemo, useRef } from "react";
import { tvc } from "@/lib/tv/colors";
import {
  seasonStats,
  timeline,
  type FallReport,
  type FallSite,
} from "@/lib/weather/foliage";
import {
  CONUS,
  useColors,
  useFeed,
  useMapScene,
  useScene,
  type Kit,
} from "../core";
import t from "../Tv.module.css";
import s from "./Social.module.css";
import {
  Bars,
  Board,
  Chart,
  Empty,
  Mini,
  Panel,
  Where,
  css,
  useDone,
} from "./PlaceKit";
import f from "./Fall.module.css";
import p from "./Place.module.css";

/**
 * The fall color screens of Jay's Social Corner, one component, two modes (`opt.mode`):
 * `map` plays the season's first-color reports across the country (the date sweeps from
 * August to the latest report, the dots cooling from yellow-green to deep red as they age) and
 * `stats` is the season in numbers. Reports are the USA National Phenology Network's: every site's
 * first colored leaves, shown as the dots they are. Two designs each (`opt.look`).
 *
 * The playback card is drawn on a canvas marked `data-live`, so a GIF or video of the screen
 * (features/tv/capture.ts) lays the card's current date and counts on every frame, not only on
 * the one the page overlay was made from.
 */
const DAY = 86_400_000;
const SWEEP = 17_000;
const HOLD = 3_500;

type Pal = { fresh: string; mid: string; late: string };

const rgb = (h: string): [number, number, number] => {
  const m = /^#?([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(h.trim());
  return m ? [+`0x${m[1]}`, +`0x${m[2]}`, +`0x${m[3]}`] : [240, 160, 48];
};
const mixc = (
  a: [number, number, number],
  b: [number, number, number],
  k: number,
) => a.map((v, i) => Math.round(v + (b[i] - v) * k));
/** Fresh yellow-green, then amber, then deep red six weeks on. */
const leaf = (p: Pal, days: number) => {
  const k = Math.max(0, Math.min(1, days / 42));
  const c =
    k < 0.5
      ? mixc(rgb(p.fresh), rgb(p.mid), k * 2)
      : mixc(rgb(p.mid), rgb(p.late), (k - 0.5) * 2);
  return `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
};

const date = (ms: number, year = false) =>
  new Date(ms)
    .toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      ...(year ? { year: "numeric" } : {}),
      timeZone: "UTC",
    })
    .toUpperCase();

/** First index in `a` (sorted) whose value is above `v`. */
function above(a: number[], v: number) {
  let lo = 0;
  let hi = a.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (a[m] <= v) lo = m + 1;
    else hi = m;
  }
  return lo;
}

type Hud = {
  asOf: number;
  start: number;
  end: number;
  total: number;
  recent: number;
  front: number | null;
  peak: { t: number; n: number } | null;
  weeks: number[];
};

function drawHud(c: HTMLCanvasElement, h: Hud, p: Pal, board: boolean) {
  const W = c.clientWidth;
  const H = c.clientHeight;
  if (!W || !H) return;
  const dpr = window.devicePixelRatio || 1;
  const pw = Math.round(W * dpr);
  const ph = Math.round(H * dpr);
  if (c.width !== pw || c.height !== ph) {
    c.width = pw;
    c.height = ph;
  }
  const g = c.getContext("2d");
  if (!g) return;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, W, H);
  const cs = getComputedStyle(c);
  const fam = (n: string, d: string) => cs.getPropertyValue(n).trim() || d;
  const russo = fam("--ff-russo", "sans-serif");
  const mono = fam("--ff-jetbrains", "monospace");
  const barlow = fam("--ff-barlowc", "sans-serif");
  const ink = fam("--tv-text", "#f4efe2");
  const u = W / 520;
  const label = (txt: string, x: number, y: number, align: CanvasTextAlign) => {
    g.textAlign = align;
    g.font = `700 ${12 * u}px ${mono}`;
    g.letterSpacing = `${2.4 * u}px`;
    g.fillStyle = leaf(p, 14);
    g.fillText(txt, x, y);
    g.letterSpacing = "0px";
  };
  const big = (txt: string, x: number, y: number, align: CanvasTextAlign) => {
    g.textAlign = align;
    g.font = `400 ${46 * u}px ${russo}`;
    g.fillStyle = ink;
    g.shadowColor = leaf(p, 10);
    g.shadowBlur = 14 * u;
    g.fillText(txt, x, y);
    g.shadowBlur = 0;
  };
  g.textBaseline = "alphabetic";
  // The date and the count.
  big(date(h.asOf), 0, 46 * u, "left");
  big(h.total.toLocaleString("en-US"), W, 46 * u, "right");
  const day = Math.max(0, Math.round((h.asOf - h.start) / DAY)) + 1;
  const days = Math.round((h.end - h.start) / DAY) + 1;
  label(`DAY ${day} OF ${days}`, 0, 68 * u, "left");
  label("FIRST-COLOR REPORTS", W, 68 * u, "right");
  // The season so far.
  const prog = Math.max(0, Math.min(1, (h.asOf - h.start) / (h.end - h.start)));
  const ty = 86 * u;
  const th = 8 * u;
  g.fillStyle = "rgba(255,255,255,0.1)";
  g.beginPath();
  g.roundRect(0, ty, W, th, th / 2);
  g.fill();
  if (prog > 0) {
    const gr = g.createLinearGradient(0, 0, W, 0);
    gr.addColorStop(0, leaf(p, 0));
    gr.addColorStop(0.5, leaf(p, 21));
    gr.addColorStop(1, leaf(p, 42));
    g.fillStyle = gr;
    g.beginPath();
    g.roundRect(0, ty, Math.max(th, W * prog), th, th / 2);
    g.fill();
    g.shadowColor = leaf(p, 0);
    g.shadowBlur = 12 * u;
    g.fillStyle = "#fff";
    g.beginPath();
    g.arc(Math.max(th / 2, W * prog), ty + th / 2, 6 * u, 0, Math.PI * 2);
    g.fill();
    g.shadowBlur = 0;
  }
  let y = 104 * u;
  if (board) {
    // Reports per week, the weeks not reached yet left dim.
    const hh = 84 * u;
    const n = h.weeks.length;
    const max = Math.max(1, ...h.weeks);
    const bw = W / n;
    h.weeks.forEach((v, i) => {
      const t0 = h.start + i * 7 * DAY;
      const reached = t0 <= h.asOf;
      const bh = Math.max(3 * u, (v / max) * hh);
      g.fillStyle = reached
        ? leaf(p, (h.asOf - t0) / DAY)
        : "rgba(255,255,255,0.1)";
      g.globalAlpha = reached ? 1 : 0.7;
      g.beginPath();
      g.roundRect(i * bw + bw * 0.14, y + hh - bh, bw * 0.72, bh, 3 * u);
      g.fill();
    });
    g.globalAlpha = 1;
    y += hh + 18 * u;
  }
  // Three facts.
  const facts: [string, string][] = [
    ["LAST 2 WEEKS", h.recent.toLocaleString("en-US")],
    ["COLOR FRONT", h.front != null ? `${Math.round(h.front)}°N` : "–"],
    ["BUSIEST WEEK", h.peak ? date(h.peak.t) : "–"],
  ];
  facts.forEach(([k, v], i) => {
    const x = (W / 3) * i;
    label(k, x, y + 12 * u, "left");
    g.textAlign = "left";
    g.font = `400 ${26 * u}px ${russo}`;
    g.fillStyle = ink;
    g.fillText(v, x, y + 42 * u);
  });
  void barlow;
}

/* ------------------------------- The map ------------------------------- */
function FallMap({ r, look }: { r: FallReport; look: string }) {
  const ctx = useScene();
  const colors = useColors();
  const pal = useMemo<Pal>(
    () => ({
      fresh: tvc(colors, "tv:fall:fresh"),
      mid: tvc(colors, "tv:fall:mid"),
      late: tvc(colors, "tv:fall:late"),
    }),
    [colors],
  );
  const stops = useMemo(() => timeline(r.start, r.end), [r]);
  const start = stops[0];
  const end = stops[stops.length - 1];
  const sorted = useMemo(
    () => [...r.sites].sort((a, b) => a[2] - b[2]) as FallSite[],
    [r],
  );
  const times = useMemo(() => sorted.map((x) => x[2]), [sorted]);
  const weeks = useMemo(() => {
    const n = Math.max(1, Math.ceil((end - start) / (7 * DAY)));
    const w = new Array<number>(n).fill(0);
    for (const x of times)
      w[Math.min(n - 1, Math.floor((x - start) / (7 * DAY)))]++;
    return w;
  }, [times, start, end]);
  const hud = useRef<HTMLCanvasElement>(null);
  const board = look === "board";
  const play = String(ctx.opt.play ?? "sweep") !== "latest" && !ctx.calm;
  const asOf = useRef(play ? start : end);
  const draw = useRef<(at: number) => void>(() => {});

  useMapScene(
    (kit: Kit) => {
      kit.src("fall-pts", {
        type: "geojson",
        data: {
          type: "FeatureCollection",
          features: sorted.map((x) => ({
            type: "Feature",
            properties: { t: x[2] },
            geometry: { type: "Point", coordinates: [x[0], x[1]] },
          })),
        },
      });
      const age = (at: number): unknown[] => [
        "/",
        ["-", at, ["get", "t"]],
        DAY,
      ];
      const color = (at: number) => [
        "interpolate",
        ["linear"],
        age(at),
        0,
        pal.fresh,
        21,
        pal.mid,
        42,
        pal.late,
      ];
      const radius = (at: number, k: number) => [
        "interpolate",
        ["linear"],
        ["zoom"],
        2,
        ["interpolate", ["linear"], age(at), 0, 6 * k, 14, 4 * k, 42, 3 * k],
        7,
        ["interpolate", ["linear"], age(at), 0, 16 * k, 14, 10 * k, 42, 7 * k],
      ];
      const filter = (at: number) => ["<=", ["get", "t"], at];
      kit.layer({
        id: "fall-halo",
        type: "circle",
        source: "fall-pts",
        filter: filter(asOf.current),
        paint: {
          "circle-color": color(asOf.current),
          "circle-radius": radius(asOf.current, 2.1),
          "circle-blur": 1,
          "circle-opacity": [
            "interpolate",
            ["linear"],
            age(asOf.current),
            0,
            0.55,
            14,
            0.18,
            42,
            0.08,
          ],
        },
      });
      kit.layer({
        id: "fall-dot",
        type: "circle",
        source: "fall-pts",
        filter: filter(asOf.current),
        paint: {
          "circle-color": color(asOf.current),
          "circle-radius": radius(asOf.current, 1),
          "circle-opacity": 0.95,
          "circle-stroke-width": 0.6,
          "circle-stroke-color": "rgba(0,0,0,0.35)",
        },
      });
      const m = kit.m;
      let last = -1;
      draw.current = (at) => {
        asOf.current = at;
        // The map only changes when the date has moved a little (a tenth of a day).
        if (Math.abs(at - last) >= DAY / 10) {
          last = at;
          for (const id of ["fall-halo", "fall-dot"]) {
            m.setFilter(id, filter(at));
            m.setPaintProperty(id, "circle-color", color(at));
          }
          m.setPaintProperty("fall-dot", "circle-radius", radius(at, 1));
          m.setPaintProperty("fall-halo", "circle-radius", radius(at, 2.1));
          m.setPaintProperty("fall-halo", "circle-opacity", [
            "interpolate",
            ["linear"],
            age(at),
            0,
            0.55,
            14,
            0.18,
            42,
            0.08,
          ]);
        }
        const total = above(times, at);
        const recent = total - above(times, at - 14 * DAY);
        const near = sorted
          .slice(above(times, at - 7 * DAY), total)
          .map((x) => x[1])
          .sort((a, b) => a - b);
        const peakWeek = (() => {
          let b: { t: number; n: number } | null = null;
          weeks.forEach((n, i) => {
            const t0 = start + i * 7 * DAY;
            if (t0 <= at && n > (b?.n ?? 0)) b = { t: t0, n };
          });
          return b;
        })();
        if (hud.current)
          drawHud(
            hud.current,
            {
              asOf: at,
              start,
              end,
              total,
              recent,
              front:
                near.length >= 3
                  ? near.length % 2
                    ? near[near.length >> 1]
                    : (near[near.length / 2 - 1] + near[near.length / 2]) / 2
                  : null,
              peak: peakWeek,
              weeks,
            },
            pal,
            board,
          );
      };
      const pad = ctx.portrait
        ? { top: 0.2, bottom: board ? 0.46 : 0.38 }
        : { right: 0.38 };
      const cam = kit.fit(CONUS, pad);
      kit.shot(cam, { ...cam, zoom: cam.zoom + 0.08 });
      draw.current(asOf.current);
      ctx.done();
      if (!play) return;
      let raf = 0;
      const t0 = performance.now();
      const tick = (now: number) => {
        const u = ((now - t0) % (SWEEP + HOLD)) / SWEEP;
        const k = Math.min(1, u);
        const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
        draw.current(start + e * (end - start));
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
      return () => cancelAnimationFrame(raf);
    },
    [r, pal, board, play],
  );

  // The card redraws when its size or the fonts change.
  useEffect(() => {
    const c = hud.current;
    if (!c) return;
    const again = () => draw.current(asOf.current);
    const ro = new ResizeObserver(again);
    ro.observe(c);
    void document.fonts?.ready.then(again);
    return () => ro.disconnect();
  }, []);

  return (
    <div className={s.dock}>
      <div className={s.card} style={css(pal.mid)}>
        <div className={t.cardHead}>Color moving south · {r.season}</div>
        <canvas
          ref={hud}
          data-live
          className={f.hud}
          style={{ aspectRatio: board ? "520 / 262" : "520 / 168" }}
          aria-label="Fall color playback: the date, the reports so far and the color front"
        />
        <div className={f.ramp}>
          <i
            style={{
              background: `linear-gradient(90deg, ${leaf(pal, 0)}, ${leaf(pal, 21)}, ${leaf(pal, 42)})`,
            }}
          />
          <span>Just turned</span>
          <span>Six weeks or more</span>
        </div>
      </div>
    </div>
  );
}

/* ----------------------------- The numbers ----------------------------- */
function FallStats({ r, look }: { r: FallReport; look: string }) {
  const colors = useColors();
  const pal: Pal = {
    fresh: tvc(colors, "tv:fall:fresh"),
    mid: tvc(colors, "tv:fall:mid"),
    late: tvc(colors, "tv:fall:late"),
  };
  const end = Date.parse(`${r.end}T00:00:00Z`);
  const st = useMemo(() => seasonStats(r, end), [r, end]);
  const start = Date.parse(`${r.start}T00:00:00Z`);
  useDone(true);
  const wmax = Math.max(1, ...st.weeks.map((w) => w.n));
  const nmax = (xs: { n: number }[]) => Math.max(1, ...xs.map((x) => x.n));
  const range = (b: { from: number; to: number }) =>
    b.from <= 0
      ? `below ${b.to}°N`
      : b.to >= 90
        ? `${b.from}°N +`
        : `${b.from}–${b.to}°N`;
  const when = (ms: number) => (Number.isFinite(ms) ? date(ms) : "–");

  if (!st.total)
    return (
      <Empty
        title="No fall color reported yet"
        text="First-color reports from the USA National Phenology Network appear as the season starts."
      />
    );

  const weekChart = (
    <Chart
      tall
      cols={st.weeks.map((w, i) => ({
        h: w.n / wmax,
        color: leaf(pal, (end - w.t) / DAY),
        label:
          i === 0 ||
          new Date(w.t).getUTCMonth() !==
            new Date(st.weeks[i - 1].t).getUTCMonth()
            ? date(w.t).replace(/ \d+$/, "")
            : "",
      }))}
    />
  );

  if (look === "regions") {
    const bands = st.bands.filter((b) => b.n > 0);
    const states = [...st.states]
      .filter((x) => Number.isFinite(x.onset))
      .sort((a, b) => a.onset - b.onset)
      .slice(0, 6);
    const species = [...st.species].sort((a, b) => b.n - a.n).slice(0, 5);
    return (
      <Board>
        <Where label={`Fall color · ${r.season}`} />
        <div className={p.cols}>
          <div className={p.stack}>
            <Panel head="The color front, north to south">
              <Bars
                rows={bands.map((b) => ({
                  label: `${b.name} · ${range(b)}`,
                  pct: b.n / nmax(bands),
                  value: when(b.onset),
                  color: leaf(pal, (end - b.onset) / DAY),
                }))}
              />
              <p
                className={p.note}
                style={{ marginTop: "calc(var(--u) * 14)" }}
              >
                The median day each band first saw color. Bars show how many
                reports it took.
              </p>
            </Panel>
            <Panel head="Mountains and lowlands">
              <Mini
                items={[
                  st.high && {
                    k: "Mountains · 1,000 m+",
                    v: when(st.high.onset),
                    sub: `${st.high.n} sites`,
                    c: pal.late,
                  },
                  st.low && {
                    k: "Lowlands · under 300 m",
                    v: when(st.low.onset),
                    sub: `${st.low.n} sites`,
                    c: pal.fresh,
                  },
                ].filter(<T,>(x: T | null | undefined): x is T => !!x)}
              />
            </Panel>
          </div>
          <div className={p.stack}>
            <Panel head="Earliest states">
              <Bars
                rows={states.map((x) => ({
                  label: x.name,
                  pct: x.n / nmax(states),
                  value: when(x.onset),
                  color: leaf(pal, (end - x.onset) / DAY),
                }))}
              />
            </Panel>
            <Panel head="Most reported species">
              <Bars
                rows={species.map((x) => ({
                  label:
                    x.name.length > 20 ? `${x.name.slice(0, 19)}…` : x.name,
                  pct: x.n / nmax(species),
                  value: x.n.toLocaleString("en-US"),
                  color: pal.mid,
                }))}
              />
            </Panel>
          </div>
        </div>
      </Board>
    );
  }

  return (
    <Board>
      <Where label={`Fall color · ${r.season}`} />
      <Mini
        items={[
          {
            k: "Reports",
            v: st.total.toLocaleString("en-US"),
            sub: "sites with first color",
            c: pal.fresh,
          },
          {
            k: "Last 2 weeks",
            v: st.recent.toLocaleString("en-US"),
            sub: "new reports",
            c: pal.mid,
          },
          {
            k: "Busiest week",
            v: st.peak ? when(st.peak.t) : "–",
            sub: st.peak ? `${st.peak.n.toLocaleString("en-US")} reports` : "",
            c: pal.late,
          },
        ]}
      />
      <Mini
        items={[
          {
            k: "First report",
            v: st.first ? when(st.first.t) : "–",
            sub: st.first
              ? `${st.first.species}${st.first.state ? ` · ${st.first.state}` : ""}`
              : "",
            c: pal.fresh,
          },
          {
            k: "Color lasts",
            v: Number.isFinite(st.lasts) ? `${Math.round(st.lasts)} days` : "–",
            sub: "median, where seen ending",
            c: pal.mid,
          },
          {
            k: "Kinds of plants",
            v: new Set(r.sites.map((x) => x[3])).size.toLocaleString("en-US"),
            sub: "trees and shrubs reported",
            c: pal.late,
          },
        ]}
      />
      <Panel head={`Reports each week since ${date(start)}`}>{weekChart}</Panel>
      <Panel head="Where color showed first">
        <Bars
          rows={st.bands
            .filter((b) => b.n > 0)
            .map((b) => ({
              label: `${b.name}`,
              pct: b.n / nmax(st.bands),
              value: when(b.onset),
              color: leaf(pal, (end - b.onset) / DAY),
            }))}
        />
      </Panel>
    </Board>
  );
}

export default function Fall() {
  const ctx = useScene();
  const mode = String(ctx.opt.mode ?? "map");
  const { data, failed } = useFeed<FallReport>("/api/tv/fall", 3_600_000);
  useDone(failed && !data);
  if (!data)
    return failed ? (
      <Empty
        title="Fall color isn't available right now"
        text="The USA National Phenology Network did not answer. It tries again within the hour."
      />
    ) : null;
  return mode === "stats" ? (
    <FallStats r={data} look={String(ctx.opt.look ?? "tiles")} />
  ) : (
    <FallMap r={data} look={String(ctx.opt.look ?? "map")} />
  );
}
