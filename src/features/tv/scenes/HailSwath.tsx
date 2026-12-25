"use client";

import { groundOn, lowerGround, raiseGround } from "./space/ground";
import { useEffect, useMemo, useState } from "react";
import { pick } from "@/lib/colors/pick";
import { tvc } from "@/lib/tv/colors";
import { dataFetch, latest } from "@/lib/data/branch";
import {
  HAIL_LEVELS,
  areaMi2,
  boundsOf,
  coreOf,
  cellsOf,
  clockAt,
  levelOf,
  thingFor,
  townsHit,
  type HailDay,
  type Town,
} from "@/lib/hail/swath";
import { hailDef } from "@/lib/hail/style";
import { useColors, useMapScene, useScene } from "../core";
import { rgb } from "./thermal";
import s from "./Hail.module.css";

let memo: Promise<HailDay | null> | null = null;
function useHail() {
  const [d, setD] = useState<HailDay | null | undefined>(undefined);
  useEffect(() => {
    memo ??= latest()
      .then((l) =>
        l?.hail
          ? dataFetch(l, "hail/hail.json").then(
              (r) => r.json() as Promise<HailDay>,
            )
          : null,
      )
      .catch(() => null);
    let on = true;
    memo.then((x) => on && setD(x));
    return () => {
      on = false;
    };
  }, []);
  return d;
}

const merc = (lat: number) =>
  Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
const LEAD = 1200;
const FLY = 2800;

/**
 * Hail Swath Reveal (W4-9): the last hail day's MRMS swaths drawn hour by hour as the storms laid
 * them down, SPC's hail reports popping in as pins, a size legend of real objects lighting up as
 * the stones grow, the towns under the swaths named, then a fly in to the biggest report and an
 * end card. MESH is a radar estimate and is labeled so.
 */
export default function HailSwath() {
  const ctx = useScene();
  const colors = useColors();
  const data = useHail();
  const hourMs = Number(ctx.opt.speed ?? 450);
  const floor = Number(ctx.opt.floor ?? 0.5);
  const finale = ctx.opt.finale !== "off";
  const [t, setT] = useState(0);
  const [stage, setStage] = useState<"run" | "big" | "end">("run");
  const [cities, setCities] = useState<
    [number, number, number, string, string][] | null
  >(null);

  useEffect(() => {
    let on = true;
    import("@/data/us-cities.json").then(
      (m) =>
        on &&
        setCities(m.default as [number, number, number, string, string][]),
    );
    return () => {
      on = false;
    };
  }, []);

  const cells = useMemo(
    () => (data ? cellsOf(data, floor) : []),
    [data, floor],
  );
  const biggest = useMemo(() => {
    if (!data?.reports.length) return null;
    return data.reports.reduce((a, b) => (b[1] > a[1] ? b : a));
  }, [data]);
  const towns = useMemo<Town[]>(
    () => (data && cities ? townsHit(data, cities, 1, 6) : []),
    [data, cities],
  );
  const area = useMemo(
    () => (data ? areaMi2(data, cells, 1) : 0),
    [data, cells],
  );

  useMapScene(
    (kit) => {
      if (!data || !cells.length) return;
      const b = boundsOf(cells, Math.max(1, floor));
      if (!b) return;
      const [w, so, e, n] = b;
      const perCell = Math.min(4, Math.max(1, 1500 / ((e - w) / data.step)));
      const W = Math.round(((e - w) / data.step) * perCell);
      const span = ((e - w) * Math.PI) / 180;
      const yN = merc(n);
      const H = Math.max(60, Math.round(((yN - merc(so)) / span) * W));
      const px = (lon: number) => ((lon - w) / (e - w)) * W;
      const py = (lat: number) => ((yN - merc(lat)) / span) * W;
      const size = perCell * 1.25;

      const main = document.createElement("canvas");
      main.width = W;
      main.height = H;
      const base = document.createElement("canvas");
      base.width = W;
      base.height = H;
      const g = main.getContext("2d")!;
      const bg = base.getContext("2d")!;
      kit.src("hail-sw", {
        type: "canvas",
        canvas: main,
        animate: true,
        coordinates: [
          [w, n],
          [e, n],
          [e, so],
          [w, so],
        ],
      });
      kit.layer({
        id: "hail-sw",
        type: "raster",
        source: "hail-sw",
        paint: { "raster-opacity": 1, "raster-fade-duration": 0 },
      });

      const ramp = HAIL_LEVELS.map((_, i) =>
        pick(colors, `hail:${i}`, hailDef(`hail:${i}`)),
      );
      const pin = pick(colors, "hail:report", hailDef("hail:report"));
      const shade = `rgba(${rgb(tvc(colors, "tv:ink"))},0.55)`;
      const flash = rgb(pick(colors, "hail:flash", hailDef("hail:flash")));

      // Each hour's boxes sweep in west to east (storms mostly move that way), small under big.
      const order = cells
        .map((c) => ({
          ...c,
          x: px(c.lon),
          y: py(c.lat),
          k: Math.max(0, levelOf(c.inch)),
        }))
        .sort((a, b) => a.hour - b.hour || a.lon - b.lon);
      const byHour: (typeof order)[] = Array.from({ length: 24 }, () => []);
      for (const c of order) byHour[Math.min(23, c.hour)].push(c);
      for (const h of byHour) h.sort((a, b) => a.lon - b.lon);
      const drawn = new Array(24).fill(0);
      const reps = data.reports
        .map((r) => ({ hour: r[0], inch: r[1], x: px(r[3]), y: py(r[2]) }))
        .filter((r) => r.x >= 0 && r.x <= W && r.y >= 0 && r.y <= H)
        .sort((a, b) => a.hour - b.hour);
      const big = biggest && { x: px(biggest[3]), y: py(biggest[2]) };
      const dot = W / 420;
      const blur = ctx.tier === "low" ? 0 : perCell * 0.9;

      const t0 = performance.now();
      const runMs = 24 * hourMs;
      let lastT = -1;
      let flew = false;
      let ended = false;
      const tick = setInterval(
        () => {
          const el = performance.now() - t0 - LEAD;
          const tt = Math.max(0, Math.min(24, el / hourMs));
          // Lay down every box whose time has come (incrementally, into the base layer).
          for (let h = 0; h < 24; h++) {
            const list = byHour[h];
            const want =
              tt >= h + 1
                ? list.length
                : tt > h
                  ? Math.floor(list.length * (tt - h))
                  : 0;
            for (let i = drawn[h]; i < want; i++) {
              const c = list[i];
              bg.fillStyle = ramp[c.k];
              bg.fillRect(c.x - size / 2, c.y - size / 2, size, size);
            }
            drawn[h] = Math.max(drawn[h], want);
          }
          g.clearRect(0, 0, W, H);
          if (blur) {
            g.filter = `blur(${blur}px)`;
            g.globalAlpha = 0.9;
            g.drawImage(base, 0, 0);
            g.filter = "none";
          }
          g.globalAlpha = blur ? 0.75 : 0.9;
          g.drawImage(base, 0, 0);
          g.globalAlpha = 1;
          // The hour being drawn glows as it lands.
          if (tt < 24) {
            g.globalCompositeOperation = "lighter";
            const h = Math.floor(tt);
            for (const hh of [h - 1, h]) {
              if (hh < 0) continue;
              const list = byHour[hh];
              const age = tt - hh;
              const a = Math.max(0, 1 - Math.max(0, age - 1) / 1.2) * 0.55;
              if (a <= 0) continue;
              g.fillStyle = `rgba(${flash},${a.toFixed(3)})`;
              for (let i = 0; i < drawn[hh]; i += ctx.tier === "low" ? 3 : 1) {
                const c = list[i];
                g.fillRect(c.x - size, c.y - size, size * 2, size * 2);
              }
            }
            g.globalCompositeOperation = "source-over";
          }
          // Report pins: a ripple as each lands, then a dot sized by the stone.
          for (const r of reps) {
            if (r.hour > tt) break;
            const age = (tt - r.hour) * hourMs;
            const rad = dot * (1.2 + r.inch * 1.1);
            if (age < 900) {
              const p = age / 900;
              g.strokeStyle = pin;
              g.globalAlpha = 1 - p;
              g.lineWidth = dot * 0.6;
              g.beginPath();
              g.arc(r.x, r.y, rad * (1 + p * 3), 0, Math.PI * 2);
              g.stroke();
            }
            g.globalAlpha = 0.95;
            g.fillStyle = shade;
            g.beginPath();
            g.arc(r.x, r.y, rad + dot * 0.5, 0, Math.PI * 2);
            g.fill();
            g.fillStyle = pin;
            g.beginPath();
            g.arc(r.x, r.y, rad, 0, Math.PI * 2);
            g.fill();
            g.globalAlpha = 1;
          }
          // The biggest stone gets a pulsing ring once the day is drawn.
          if (big && tt >= 24) {
            const p = ((el - runMs) % 1400) / 1400;
            g.strokeStyle = ramp[ramp.length - 2];
            g.lineWidth = dot * 0.9;
            for (const q of [p, (p + 0.5) % 1]) {
              g.globalAlpha = 1 - q;
              g.beginPath();
              g.arc(big.x, big.y, dot * (4 + q * 14), 0, Math.PI * 2);
              g.stroke();
            }
            g.globalAlpha = 1;
          }
          const rt = Math.round(tt * 10) / 10;
          if (rt !== lastT) {
            lastT = rt;
            setT(rt);
          }
          if (!flew && el > runMs + 500) {
            flew = true;
            if (finale && biggest && !ctx.calm) {
              setStage("big");
              const z = kit.m.getZoom?.() ?? 5;
              kit.m.easeTo({
                center: [biggest[3], biggest[2]],
                zoom: Math.max(z + 1.6, 7.2),
                pitch: ctx.tier === "high" ? 42 : 30,
                bearing: -10,
                duration: FLY,
                essential: true,
              });
            }
          }
          if (!ended && el > runMs + (finale ? FLY + 3200 : 1800)) {
            ended = true;
            setStage("end");
          }
        },
        ctx.tier === "low" ? 110 : 55,
      );
      const up = groundOn(ctx);
      const cam = kit.fit(
        up ? coreOf(cells) : b,
        ctx.portrait
          ? { top: 0.2, bottom: 0.34 }
          : { top: 0.16, bottom: 0.16, left: 0.2, right: 0.05 },
      );
      raiseGround(kit, ctx, cam.zoom + 0.8);
      // Tilted, the same picture holds far more land, so the camera comes in closer and glides east.
      kit.shot(
        {
          ...cam,
          center: [
            cam.center[0] - (up ? 90 / 2 ** cam.zoom : 0),
            cam.center[1],
          ],
          zoom: cam.zoom + (up ? 0.5 : -0.25),
          pitch: up ? 48 : 0,
          bearing: up ? 14 : 0,
        },
        {
          ...cam,
          center: [
            cam.center[0] + (up ? 30 / 2 ** cam.zoom : 0),
            cam.center[1],
          ],
          zoom: cam.zoom + (up ? 1 : 0.15),
          pitch: up ? 57 : 0,
          bearing: up ? -12 : 0,
        },
      );
      const done = setTimeout(() => ctx.done(), 900);
      return () => {
        clearInterval(tick);
        clearTimeout(done);
        lowerGround(ctx);
      };
    },
    [data, cells, colors, hourMs, finale],
  );

  if (data === null)
    return (
      <div className={s.root}>
        <p className={s.empty}>
          The hail swaths are being built from NOAA radar. They refresh every
          morning.
        </p>
      </div>
    );
  if (!data) return <div className={s.root} />;

  const day = new Date(`${data.day}T12:00:00Z`).toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
  const sofar = data.reports.filter((r) => r[0] <= t);
  const top = sofar.reduce((a, r) => Math.max(a, r[1]), 0);
  const meshTop = cells.reduce(
    (a, c) => (c.hour <= t ? Math.max(a, c.inch) : a),
    0,
  );
  const reached = levelOf(Math.max(top, meshTop));
  const passed = towns.filter((x) => x.hour + 1 <= t).slice(-3);
  const vars = Object.fromEntries(
    HAIL_LEVELS.map((_, i) => [
      `--h${i}`,
      pick(colors, `hail:${i}`, hailDef(`hail:${i}`)),
    ]),
  );

  return (
    <div
      className={s.root}
      data-portrait={ctx.portrait || undefined}
      style={vars}
    >
      <header className={s.head}>
        <span>Hail Swath Reveal</span>
        <b>{day}</b>
        <em>Radar estimated hail size (MRMS MESH) and SPC hail reports</em>
      </header>
      <section className={s.clock}>
        <b>{clockAt(data.start, Math.min(t, 24))}</b>
        <span>Central time</span>
        <i style={{ transform: `scaleX(${Math.min(1, t / 24)})` }} />
      </section>
      <section className={s.count}>
        <div>
          <b>{sofar.length}</b>
          <span>hail reports</span>
        </div>
        <div>
          <b>{top ? `${top.toFixed(2)}″` : "None yet"}</b>
          <span>
            {top ? `biggest so far, ${thingFor(top)}` : "biggest so far"}
          </span>
        </div>
      </section>
      <ol className={s.legend}>
        {HAIL_LEVELS.map((l, i) => (
          <li key={l.inch} data-on={i <= reached || undefined}>
            <Stone i={i} />
            <span>
              <b>{l.thing}</b>
              {l.inch}″
            </span>
          </li>
        ))}
      </ol>
      {passed.length > 0 && stage === "run" && (
        <ul className={s.towns}>
          {passed.map((x) => (
            <li key={x.name + x.st}>
              Hail over{" "}
              <b>
                {x.name}, {x.st}
              </b>
              <em>
                up to {x.inch.toFixed(2)}″, {thingFor(x.inch)}
              </em>
            </li>
          ))}
        </ul>
      )}
      {stage !== "run" && biggest && (
        <section className={s.big}>
          <span>Biggest hailstone reported</span>
          <b>{biggest[1].toFixed(2)}″</b>
          <em>
            {thingFor(biggest[1])} size near {biggest[4]}, {biggest[5]} at{" "}
            {clockAt(data.start, biggest[0])} CT
          </em>
        </section>
      )}
      {stage === "end" && (
        <div className={s.end}>
          <b>{day}</b>
          <ul>
            <li>
              <strong>{data.reports.length}</strong> hail reports
            </li>
            <li>
              <strong>{area.toLocaleString("en-US")}</strong> square miles under
              hail of an inch or more
            </li>
            {towns.length > 0 && (
              <li>
                Towns hit:{" "}
                {towns
                  .slice(0, 4)
                  .map((x) => x.name)
                  .join(", ")}
              </li>
            )}
          </ul>
          <em>weather.sswx.space</em>
        </div>
      )}
      <span className={s.note}>
        Swaths are radar estimates; pins are reports from spotters and the
        public.
      </span>
    </div>
  );
}

/** A small drawing of each everyday object on the hail size chart. */
function Stone({ i }: { i: number }) {
  const r = [5, 6.5, 8, 10, 12.5, 15][i];
  const fill = `var(--h${i})`;
  return (
    <svg viewBox="-16 -16 32 32" aria-hidden className={s.stone}>
      <circle r={r} fill={fill} className={s.edge} strokeWidth="1.1" />
      {i === 0 && (
        <path d="M-2.6 -2 a3 3 0 0 1 4 -1" className={s.edge} fill="none" />
      )}
      {(i === 1 || i === 2) && (
        <circle r={r - 2.2} fill="none" className={s.ring} strokeWidth="1" />
      )}
      {i === 3 &&
        [
          [-4, -3],
          [0, -5],
          [4, -3],
          [-5, 1.5],
          [-1, 0],
          [3, 1.5],
          [-2, 4.5],
          [2.5, 5],
        ].map(([x, y]) => (
          <circle key={`${x}${y}`} cx={x} cy={y} r="1.1" className={s.dimple} />
        ))}
      {(i === 4 || i === 5) && (
        <>
          <path
            d={`M${-r * 0.55} ${-r * 0.8} Q${-r * 0.15} 0 ${-r * 0.55} ${r * 0.8}`}
            className={s.stitch}
            strokeWidth="1.3"
            fill="none"
            strokeDasharray="1.6 1.4"
          />
          <path
            d={`M${r * 0.55} ${-r * 0.8} Q${r * 0.15} 0 ${r * 0.55} ${r * 0.8}`}
            className={s.stitch}
            strokeWidth="1.3"
            fill="none"
            strokeDasharray="1.6 1.4"
          />
        </>
      )}
    </svg>
  );
}
