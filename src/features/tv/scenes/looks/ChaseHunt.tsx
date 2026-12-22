"use client";

import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import {
  CloudLightning,
  Flag,
  Navigation,
  ShieldAlert,
  Sunset,
  TriangleAlert,
  Zap,
} from "lucide-react";
import {
  BANDS,
  BUST_STEPS,
  bandIndex,
  bustStep,
  hailName,
} from "@/lib/chase/score";
import { pick } from "@/lib/colors/pick";
import { SPC_PALETTES } from "@/lib/colors/spc";
import { compassWord } from "@/lib/lightning/around";
import { sunPosition } from "@/lib/sky/astro";
import { HAZ, HAZARDS } from "@/lib/timing/calc";
import { tvc } from "@/lib/tv/colors";
import { sunDay } from "@/lib/weather/daylight";
import { CONUS, useColors, useFeed, useMapScene, useScene } from "../../core";
import { drawAreas } from "../Spc";
import { Empty, useDone } from "../PlaceKit";
import { type HudCtx, alpha } from "../video/clip";
import { mix, rng } from "../video/skyart";
import {
  Layers,
  type Win,
  clamp,
  darkness,
  glow,
  lay,
  moonOrb,
  pill,
  ridge,
  sky,
  skyAt,
  stars,
  sun,
  tag,
  town,
} from "./art";
import {
  Box,
  Stage,
  type Boxes,
  tone,
  useNow,
  useTitle,
  useZone,
} from "./Stage";
import { type Storm, body, kindOf, paintStorm, stirStorm } from "./storm";
import s from "./Stage.module.css";
import d from "./ChaseHunt.module.css";

type Target = {
  place: string;
  lat: number;
  lon: number;
  score: number;
  peak: string;
  motion?: { mph: number; to: number } | null;
  mode: { mode: string; flavor: string; hailIn: number; notes: string[] };
  bust: { pct: number; reasons: string[] };
  spc: { cat: number; torn: number; hail: number; wind: number };
  why: string[];
};
type Out = {
  day: string | null;
  quiet: boolean;
  spcTop: number;
  targets: Target[];
};
const HOUR = 3_600_000;
const CATS = [
  "None",
  "Thunder",
  "Marginal",
  "Slight",
  "Enhanced",
  "Moderate",
  "High",
];
const US: Target = {
  place: "",
  lat: 38.6,
  lon: -97.6,
  score: 0,
  peak: "",
  mode: { mode: "", flavor: "n/a", hailIn: 0, notes: [] },
  bust: { pct: 0, reasons: [] },
  spc: { cat: 0, torn: 0, hail: 0, wind: 0 },
  why: [],
};

/** The point `mi` miles from a target along a bearing (flat enough at this size). */
const away = (t: { lat: number; lon: number }, deg: number, mi: number) => {
  const a = (deg * Math.PI) / 180;
  return [
    t.lon + (Math.sin(a) * mi) / (69.1 * Math.cos((t.lat * Math.PI) / 180)),
    t.lat + (Math.cos(a) * mi) / 69.1,
  ] as [number, number];
};
const bare = (place: string) => place.replace(/^near /, "");
type Projected = {
  project?: (at: [number, number]) => { x: number; y: number };
};

/**
 * Storm Chasing Outlook, second design: the day from the driver's seat. Through the windshield is
 * the storm the outlook expects, painted from its own storm mode, hail and the light of the peak
 * hour, with the target's name on the road sign ahead. On the dash the chase score is the
 * tachometer and the screen beside it is the live map: SPC's areas, range rings around the target
 * and where a storm there will be one, two and three hours later.
 */
export default function ChaseHunt() {
  const ctx = useScene();
  const colors = useColors();
  const layers = useRef<Layers>(null);
  const pane = useRef<HTMLElement>(null);
  const [seat, setSeat] = useState("");
  const now = useNow(60_000);
  const { data, failed } = useFeed<Out>("/api/tv/chase", 900_000);
  const { data: spc, failed: spcFailed } = useFeed<{ data: object }>(
    "/api/tv/spc?day=1&hazard=cat&intensity=0&prob=0",
    600_000,
  );
  const ts = useMemo(() => data?.targets ?? [], [data]);
  const t = ts[0] ?? null;
  const two = ts[1] ?? null;
  const at = t ?? US;
  const tz = useZone({ lat: at.lat, lon: at.lon, label: "" });
  const TC = [tvc(colors, "tv:chase:1"), tvc(colors, "tv:chase:2")];
  useTitle(
    data && !t ? "No Chase Targets Today" : null,
    data
      ? t
        ? `SPC ${CATS[t.spc.cat]?.toLowerCase() ?? ""} risk day: where to go and what to expect`
        : "Nothing worth the drive. The outlook is rebuilt every morning."
      : null,
  );

  const ready = !!data && !!tz && !!seat && (!!spc || spcFailed);
  useDone(failed && !data);
  useMapScene(
    (kit) => {
      if (!ready) return;
      if (spc)
        drawAreas(
          kit,
          "tvc-spc",
          spc.data,
          "low",
          true,
          tvc(colors, "tv:spc:tstm"),
        );
      if (t) {
        const pts = ts.flatMap((x, i) => [
          ...[0, 90, 180, 270].map((a) => away(x, a, i ? 40 : 66)),
          ...(i === 0 && x.motion
            ? [away(x, x.motion.to, x.motion.mph * 2.4)]
            : []),
        ]);
        const lon = pts.map((p) => p[0]);
        const lat = pts.map((p) => p[1]);
        const cam = kit.fit(
          [
            Math.min(...lon),
            Math.min(...lat),
            Math.max(...lon),
            Math.max(...lat),
          ],
          { top: 0.14, bottom: 0.09, left: 0.07, right: 0.05 },
        );
        // Two targets stacked north to south need the map flatter to stay in view.
        const tall =
          Math.max(...lat) - Math.min(...lat) >
          0.66 * (Math.max(...lon) - Math.min(...lon));
        kit.shot(
          { ...cam, zoom: cam.zoom - 0.22, pitch: 20, bearing: 6 },
          {
            ...cam,
            zoom: cam.zoom - (tall ? 0.12 : 0),
            pitch: ctx.tier === "low" || tall ? 24 : 44,
            bearing: tall ? -4 : -8,
          },
          { follow: true },
        );
      } else {
        // No target to follow: the whole country, whatever start view the owner saved.
        kit.m.stop();
        kit.m.jumpTo({
          ...kit.fit(CONUS, { top: 0.05, bottom: 0.05 }),
          pitch: 0,
          bearing: 0,
        });
      }
      ctx.done();
    },
    [ready, spc, colors, seat, t?.place],
  );
  // The map's place goes back to where other screens expect it.
  useEffect(
    () => () => {
      for (const k of ["x", "y", "w", "h"])
        pane.current?.style.removeProperty(`--map-${k}`);
    },
    [],
  );
  const onBoxes = (box: Boxes, stage: HTMLElement) => {
    const pic = stage.closest<HTMLElement>("[data-pic]");
    const m = box("map");
    if (!pic || !m.w) return;
    pane.current = pic;
    const a = stage.getBoundingClientRect();
    const b = pic.getBoundingClientRect();
    const k = stage.clientWidth / (a.width || 1);
    const to = {
      x: m.x + (a.left - b.left) * k,
      y: m.y + (a.top - b.top) * k,
      w: m.w,
      h: m.h,
    };
    for (const [n, v] of Object.entries(to))
      pic.style.setProperty(`--map-${n}`, `${v.toFixed(1)}px`);
    const key = `${Math.round(m.w)}x${Math.round(m.h)}`;
    if (key === seat) return;
    ctx.map?.resize();
    setSeat(key);
  };

  if (!data)
    return failed ? (
      <Empty
        title="No outlook yet"
        text="Today's chase outlook is not ready. It is rebuilt every morning."
      />
    ) : null;

  const bandColor = (i: number) =>
    pick(colors, `chase:band:${i}`, BANDS[i].color);
  const bi = bandIndex(at.score);
  const c = bandColor(Math.max(0, bi));
  const peak = t ? Date.parse(t.peak) : 0;
  const day = data.day ?? new Date(now ?? 0).toISOString().slice(0, 10);
  const down = sunDay(at.lat, at.lon, day).set?.getTime() ?? null;
  const clock = (ms: number, zone = false) =>
    new Intl.DateTimeFormat("en-US", {
      timeZone: tz ?? undefined,
      hour: "numeric",
      ...(ms % HOUR ? { minute: "2-digit" } : {}),
      ...(zone ? { timeZoneName: "short" } : {}),
    }).format(ms);
  const storm: Storm = {
    kind: t && !/^Showers/.test(t.mode.mode) ? kindOf(t.mode.mode) : "fair",
    flavor: at.mode.flavor,
    hail: at.mode.hailIn,
    alt: sunPosition(
      new Date(t ? peak : (down ?? now ?? 0) - 1.4 * HOUR),
      at.lat,
      at.lon,
    ).altitude,
    seed: 7,
  };
  const spark = tvc(colors, "tv:astro:sun");

  const draw: Parameters<typeof Stage>[0]["draw"] = (h, box) => {
    const L = (layers.current ??= new Layers());
    const { g, w, h: H, u } = h;
    const view = box("view");
    const dash = box("dash");
    if (!view.w || !dash.w) return;
    const edge = dash.y - 30 * u;
    const land = edge - Math.min(150 * u, (edge - view.y) * 0.28);
    const b: Win = { x: w * -0.04, y: 0, w: w * 0.94, h: land };
    const night = darkness(storm.alt);
    const dim = clamp(night + (storm.kind === "fair" ? 0 : 0.34));
    const vx = body(b).cx - body(b).r * 0.12;

    // Sky, storm and land.
    lay(
      h,
      L.full(
        h,
        "out",
        `${storm.kind}|${storm.flavor}|${storm.hail}|${Math.round(storm.alt)}|${Math.round(land)}`,
        (p) => {
          sky(
            p,
            { x: 0, y: 0, w, h: land + 2 },
            storm.alt,
            storm.kind === "fair" ? 0 : 0.3,
          );
          if (storm.kind !== "fair") {
            // The bright gap under the base, on the side the sun is on.
            const [, , low] = skyAt(storm.alt);
            const gr = p.createLinearGradient(
              0,
              land - (land - 0) * 0.34,
              0,
              land,
            );
            const warm = mix(low, "#ffd98a", 0.4 * (1 - night));
            gr.addColorStop(0, alpha(warm, 0));
            gr.addColorStop(1, alpha(warm, 0.85 * (1 - night * 0.7)));
            p.fillStyle = gr;
            p.fillRect(0, land * 0.6, w, land * 0.4 + 2);
          }
          if (storm.kind !== "fair") {
            const gr = p.createLinearGradient(body(b).cx, 0, w, 0);
            gr.addColorStop(0, "rgba(14,20,32,0)");
            gr.addColorStop(0.55, "rgba(14,20,32,0.5)");
            gr.addColorStop(1, "rgba(14,20,32,0.34)");
            p.fillStyle = gr;
            p.fillRect(0, 0, w, land);
          }
          paintStorm(p, w, b, storm, u);
          const far = mix(
            skyAt(storm.alt, 0.5)[2],
            "#0a1018",
            0.62 + 0.2 * night,
          );
          ridge(
            p,
            { x: 0, y: land - 26 * u, w, h: 26 * u },
            20 * u,
            far,
            5,
            land + 2,
          );
          town(p, w * 0.03, w * 0.22, land + 2 * u, 19 * u, 41, {
            color: () => mix(far, "#05080d", 0.4),
            lit: () => clamp(dim * 1.2),
            dense: 0.3,
          });
          // Fields to the dash, their rows running to the storm.
          const f = p.createLinearGradient(0, land, 0, edge + 40 * u);
          f.addColorStop(0, mix("#6d7440", "#070b0c", dim * 0.86));
          f.addColorStop(0.35, mix("#59682f", "#070b0c", dim * 0.88));
          f.addColorStop(1, mix("#2f3d1c", "#05080a", dim * 0.9));
          p.fillStyle = f;
          p.fillRect(0, land, w, edge - land + 60 * u);
          const r = rng(12);
          p.save();
          p.beginPath();
          p.rect(0, land, w, edge - land + 60 * u);
          p.clip();
          for (let i = -34; i <= 34; i++) {
            if (Math.abs(i) < 3) continue;
            p.strokeStyle =
              r() > 0.5 ? "rgba(255,240,180,0.07)" : "rgba(0,0,0,0.2)";
            p.lineWidth = (1 + 3 * r()) * u;
            p.beginPath();
            p.moveTo(vx + i * 3 * u, land);
            p.lineTo(vx + i * w * 0.075, edge + 70 * u);
            p.stroke();
          }
          p.restore();
        },
      ),
    );
    if (storm.kind === "fair") {
      stars(h, { x: 0, y: 0, w, h: land }, night * 0.9, { n: 200, seed: 9 });
      if (storm.alt > -1)
        sun(
          h,
          w * 0.3,
          land - land * clamp(0.12 + storm.alt / 70, 0.1, 0.7),
          34 * u,
          { color: spark },
        );
      else
        moonOrb(
          h,
          w * 0.3,
          land * 0.4,
          30 * u,
          now ?? 0,
          tvc(colors, "tv:astro:moon"),
        );
    } else stirStorm(h, b, storm, "#cfe0ff");
    road(h, vx, land, edge + 44 * u, dim);

    // The sign's posts.
    const sg = box("sign");
    if (sg.w)
      for (const k of [0.2, 0.8]) {
        const x = sg.x + sg.w * k;
        const gr = g.createLinearGradient(x - 6 * u, 0, x + 6 * u, 0);
        gr.addColorStop(0, "#5b6470");
        gr.addColorStop(0.4, "#c5ccd6");
        gr.addColorStop(1, "#39404a");
        g.fillStyle = gr;
        g.fillRect(
          x - 6 * u,
          sg.y + sg.h - 2 * u,
          12 * u,
          edge + 40 * u - sg.y - sg.h,
        );
      }

    // The dash.
    lay(
      h,
      L.full(h, "dash", `${Math.round(edge)}|${c}`, (p) => {
        const lip = (dy: number) => {
          p.beginPath();
          p.moveTo(-20 * u, edge + 58 * u + dy);
          p.bezierCurveTo(
            w * 0.2,
            edge - 10 * u + dy,
            w * 0.8,
            edge - 10 * u + dy,
            w + 20 * u,
            edge + 58 * u + dy,
          );
        };
        const m = p.createLinearGradient(0, edge, 0, H);
        m.addColorStop(0, "#232b3a");
        m.addColorStop(0.05, "#121824");
        m.addColorStop(0.4, "#0a0e18");
        m.addColorStop(1, "#04060c");
        lip(0);
        p.lineTo(w + 20 * u, H);
        p.lineTo(-20 * u, H);
        p.closePath();
        p.shadowColor = "rgba(0,0,0,0.85)";
        p.shadowBlur = 46 * u;
        p.fillStyle = m;
        p.fill();
        p.shadowBlur = 0;
        lip(1.5 * u);
        p.strokeStyle = "rgba(255,255,255,0.28)";
        p.lineWidth = 2 * u;
        p.stroke();
        // Stitching, then the light strip in the day's color.
        lip(13 * u);
        p.setLineDash([10 * u, 7 * u]);
        p.strokeStyle = "rgba(255,255,255,0.13)";
        p.lineWidth = 2 * u;
        p.stroke();
        p.setLineDash([]);
        for (const [lw, a] of [
          [18, 0.1],
          [8, 0.26],
          [2.6, 1],
        ]) {
          lip(24 * u);
          p.strokeStyle = alpha(mix(c, "#ffffff", a === 1 ? 0.35 : 0), a);
          p.lineWidth = lw * u;
          p.stroke();
        }
      }),
    );
    gauge(h, box("gauge"), at.score, (v) =>
      bandColor(Math.max(0, bandIndex(v))),
    );

    // The live map shows through the painting here, with the chase drawn over it.
    const m = box("map");
    const rad = 26 * u;
    const face = () => {
      g.beginPath();
      g.roundRect(m.x, m.y, m.w, m.h, rad);
    };
    g.save();
    face();
    g.clip();
    g.clearRect(m.x, m.y, m.w, m.h);
    const mp = ctx.map as unknown as Projected | null;
    if (mp?.project && t)
      try {
        targets(
          h,
          m,
          ts,
          (p) => {
            const q = mp.project!(p);
            return [m.x + q.x, m.y + q.y];
          },
          TC,
        );
      } catch {
        /* the map is between styles */
      }
    const glass = g.createLinearGradient(m.x, m.y, m.x + m.w * 0.7, m.y + m.h);
    glass.addColorStop(0, "rgba(255,255,255,0.14)");
    glass.addColorStop(0.28, "rgba(255,255,255,0.03)");
    glass.addColorStop(0.3, "rgba(255,255,255,0)");
    g.fillStyle = glass;
    g.fillRect(m.x, m.y, m.w, m.h);
    g.restore();
    face();
    g.lineWidth = 9 * u;
    g.strokeStyle = "#05070d";
    g.stroke();
    g.lineWidth = 2 * u;
    g.strokeStyle = alpha(mix(c, "#ffffff", 0.3), 0.75);
    g.shadowColor = c;
    g.shadowBlur = 24 * u;
    g.stroke();
    g.shadowBlur = 0;
  };

  const stops = t
    ? [
        {
          k: "In position by",
          v: clock(peak - HOUR),
          at: peak - HOUR,
          Icon: Flag,
          c: TC[1],
        },
        { k: "Storms peak", v: clock(peak, true), at: peak, Icon: Zap, c },
        ...(down
          ? [
              {
                k: "Sunset",
                v: clock(Math.round(down / 60_000) * 60_000),
                at: down,
                Icon: Sunset,
                c: tvc(colors, "tv:sun:sunset"),
              },
            ]
          : []),
      ].sort((a, z) => a.at - z.at)
    : [];
  const light = down && t ? (down - peak) / HOUR : null;
  const bust = bustStep(at.bust.pct);
  const cat = (n: number) =>
    n > 0
      ? pick(colors, `spc:cat:${n - 1}`, SPC_PALETTES.cat[n - 1].color)
      : "#7d8597";

  return (
    <Stage draw={draw} onBoxes={onBoxes} className={d.root}>
      <Box name="view" className={d.view}>
        <div className={d.sign} data-box="sign">
          <small>{t ? "Target 1 · near" : "Today"}</small>
          <b>{t ? bare(t.place) : "No targets"}</b>
          <span>
            {t ? `Storms peak at ${clock(peak, true)}` : "Keep the tank full"}
          </span>
        </div>
      </Box>
      <div className={`${d.dash} ${t ? "" : d.calm}`} data-box="dash">
        <Box name="gauge" className={d.gauge}>
          <small>Chase score</small>
          <b>{Math.round(at.score)}</b>
          <span style={tone(c)}>{BANDS[Math.max(0, bi)].label}</span>
        </Box>
        <Box name="map" className={d.map}>
          <div>
            <span>
              <i style={{ background: cat(data.spcTop) }} />
              SPC today: {CATS[data.spcTop]?.toLowerCase() ?? "none"}
              {data.spcTop > 1 ? " risk" : ""}
            </span>
            {t && <span>Rings: 25 and 50 miles</span>}
          </div>
        </Box>
        {t ? (
          <>
            <div className={d.cells}>
              <div className={`${s.glass} ${s.cell} ${d.cell}`} style={tone(c)}>
                <small>
                  <CloudLightning aria-hidden /> Storm mode
                </small>
                <b className={d.words}>{t.mode.mode}</b>
                <em>
                  {t.mode.flavor !== "n/a"
                    ? `${t.mode.flavor} supercells`
                    : "Not supercells"}
                  {t.mode.hailIn > 0
                    ? `, hail to ${t.mode.hailIn}" (${hailName(t.mode.hailIn)})`
                    : ""}
                </em>
              </div>
              <div
                className={`${s.glass} ${s.cell} ${d.cell}`}
                style={tone(mix(cat(t.spc.cat), "#ffffff", 0.35))}
              >
                <small>
                  <ShieldAlert aria-hidden /> SPC odds here
                </small>
                {HAZARDS.map((k) => {
                  const v = k === "tornado" ? t.spc.torn : t.spc[k];
                  return (
                    <div
                      key={k}
                      className={d.odd}
                      style={tone(pick(colors, `timing:${k}`, HAZ[k].color))}
                    >
                      <span>{HAZ[k].label}</span>
                      <i style={{ ["--v" as string]: Math.min(1, v / 60) }} />
                      <strong>{v}%</strong>
                    </div>
                  );
                })}
              </div>
              <div
                className={`${s.glass} ${s.cell} ${d.cell}`}
                style={tone(TC[0])}
              >
                <small>
                  <TriangleAlert aria-hidden /> Bust risk
                </small>
                <b>
                  {Math.round(t.bust.pct)}% <i>{BUST_STEPS[bust]}</i>
                </b>
                <em>{t.bust.reasons[0] ?? "No obvious way it fails."}</em>
              </div>
              <div
                className={`${s.glass} ${s.cell} ${d.cell}`}
                style={tone(TC[1])}
              >
                <small>
                  <Navigation aria-hidden />{" "}
                  {t.motion ? "Storm motion" : "Why here"}
                </small>
                {t.motion ? (
                  <>
                    <b>
                      {Math.round(t.motion.mph)} <i>mph</i>
                      <Navigation
                        aria-hidden
                        className={d.arrow}
                        style={{ rotate: `${t.motion.to - 45}deg` }}
                      />
                    </b>
                    <em>
                      Moving {compassWord(t.motion.to)}
                      {t.motion.mph >= 45
                        ? ": hard to keep up with"
                        : t.motion.mph <= 25
                          ? ": easy to stay with"
                          : ""}
                    </em>
                  </>
                ) : (
                  <em>{t.why[0]}</em>
                )}
              </div>
            </div>
            <div className={`${s.glass} ${d.clock}`} style={tone(c)}>
              {stops.map((x, i) => (
                <Fragment key={x.k}>
                  {i > 0 && <hr />}
                  <div style={tone(x.c)}>
                    <x.Icon aria-hidden />
                    <small>{x.k}</small>
                    <b>{x.v}</b>
                  </div>
                </Fragment>
              ))}
              {light != null && (
                <p>
                  {light <= 0
                    ? "Peaks after dark: no daylight to see them by"
                    : `${light < 1 ? "Under an hour" : `${Math.round(light * 2) / 2} ${light < 1.25 ? "hour" : "hours"}`} of daylight after the peak`}
                </p>
              )}
            </div>
            {two && (
              <div className={`${s.glass} ${d.two}`} style={tone(TC[1])}>
                <i>2</i>
                <div>
                  <b>{bare(two.place)}</b>
                  <em>{two.mode.mode}</em>
                </div>
                <span>
                  <b>{Math.round(two.score)}</b> score
                </span>
                <span>
                  <b>{clock(Date.parse(two.peak))}</b> peak
                </span>
                <span>
                  <b>{Math.round(two.bust.pct)}%</b> bust
                </span>
              </div>
            )}
          </>
        ) : (
          <p className={`${s.glass} ${d.rest}`} style={tone(c)}>
            <b>Stay home today</b>
            No place in the country clears the bar for a chase. The outlook
            looks again every morning, and the map shows everything SPC is
            watching.
          </p>
        )}
      </div>
    </Stage>
  );
}

/** The road running to the storm: its center line, posts and wires come toward you. */
function road(h: HudCtx, vx: number, y0: number, y1: number, dim: number) {
  const { g, w, u, sec } = h;
  const D = y1 - y0;
  const at = (z: number) => y0 + D / z;
  const half = (z: number) => (w * 0.23) / z;
  const drift = (z: number) => vx + (w * 0.5 - vx) * (1 / z);
  g.save();
  g.beginPath();
  g.rect(0, y0, w, D);
  g.clip();
  const gr = g.createLinearGradient(0, y0, 0, y1);
  gr.addColorStop(0, mix("#6b6f76", "#0b0e14", dim * 0.7));
  gr.addColorStop(1, mix("#33363d", "#07090e", dim * 0.75));
  g.fillStyle = gr;
  g.beginPath();
  g.moveTo(vx - 2 * u, y0);
  g.lineTo(vx + 2 * u, y0);
  g.lineTo(drift(1) + half(1), y1);
  g.lineTo(drift(1) - half(1), y1);
  g.fill();
  // Headlights, once it is dim enough to need them.
  if (dim > 0.3) {
    g.globalCompositeOperation = "lighter";
    glow(g, drift(1.25), at(1.25), w * 0.2, "#ffe9bd", 0.34 * dim, 0.34);
    g.globalCompositeOperation = "source-over";
  }
  g.fillStyle = alpha("#f2f2ea", 0.7 - 0.2 * dim);
  for (const e of [-1, 1]) {
    g.beginPath();
    g.moveTo(vx, y0);
    g.lineTo(drift(1) + e * half(1) * 0.93, y1);
    g.lineTo(drift(1) + e * half(1) * 0.89, y1);
    g.fill();
  }
  const go = (sec * 2.2) % 1;
  g.fillStyle = "#f7c844";
  for (let i = 0; i < 22; i++) {
    const a = 1 + (i + 1 - go) * 0.85;
    const z = Math.max(1, a);
    const zz = a + 0.4;
    if (zz <= 1) continue;
    g.globalAlpha = clamp(1.4 - z / 14, 0.1, 1);
    g.beginPath();
    g.moveTo(drift(z) - half(z) * 0.026, at(z));
    g.lineTo(drift(z) + half(z) * 0.026, at(z));
    g.lineTo(drift(zz) + half(zz) * 0.026, at(zz));
    g.lineTo(drift(zz) - half(zz) * 0.026, at(zz));
    g.fill();
  }
  g.restore();
  // Power poles on the left.
  g.save();
  const ink = mix("#2c2a26", "#05070b", dim * 0.7);
  g.strokeStyle = ink;
  const walk = (sec * 0.42) % 1;
  let was: [number, number, number] | null = null;
  for (let i = 12; i >= 0; i--) {
    const z = 0.72 + (i + 1 - walk) * 1.05;
    const x = drift(z) - half(z) * 2.15;
    const foot = at(z);
    const tall = (D * 1.75) / z;
    g.globalAlpha = clamp(1.3 - z / 13);
    g.lineWidth = Math.max(1, (11 * u) / z);
    g.beginPath();
    g.moveTo(x, foot);
    g.lineTo(x, foot - tall);
    g.moveTo(x - tall * 0.16, foot - tall * 0.9);
    g.lineTo(x + tall * 0.16, foot - tall * 0.9);
    g.stroke();
    if (was) {
      g.lineWidth = Math.max(0.6, (2.4 * u) / z);
      g.beginPath();
      for (const e of [-0.15, 0.15]) {
        const [ax, ay, at2] = was;
        g.moveTo(ax + at2 * e, ay);
        const bx = x + tall * e;
        const by = foot - tall * 0.91;
        g.quadraticCurveTo(
          (ax + bx) / 2,
          Math.max(ay, by) -
            (Math.max(ay, by) - Math.min(ay, by)) * 0.35 +
            tall * 0.05,
          bx,
          by,
        );
      }
      g.stroke();
    }
    was = [x, foot - tall * 0.91, tall];
  }
  g.restore();
}

/** The chase score as a tachometer: fifty-one lights, lit up to today's score. */
function gauge(h: HudCtx, b: Win, score: number, color: (v: number) => string) {
  if (!b.w) return;
  const { g, u, sec } = h;
  const R = Math.min(b.w, b.h * 1.1) / 2;
  const x = b.x + b.w / 2;
  const y = b.y + Math.min(b.h / 2 + R * 0.08, b.h - R * 0.82);
  const k = clamp(sec / 1.5);
  const now = score * (1 - (1 - k) ** 3);
  const N = 51;
  const a0 = Math.PI * 0.78;
  const a1 = Math.PI * 2.22;
  const dark = g.createRadialGradient(x, y, 0, x, y, R * 1.05);
  dark.addColorStop(0, "rgba(3,5,11,0.92)");
  dark.addColorStop(0.9, "rgba(8,12,22,0.86)");
  dark.addColorStop(1, "rgba(8,12,22,0)");
  g.fillStyle = dark;
  g.beginPath();
  g.arc(x, y, R * 1.05, 0, 7);
  g.fill();
  glow(g, x, y, R * 1.1, color(score), 0.26);
  g.save();
  g.lineCap = "round";
  for (let i = 0; i < N; i++) {
    const v = (i / (N - 1)) * 100;
    const a = a0 + ((a1 - a0) * i) / (N - 1);
    const on = v <= now + 0.01;
    const big = i % 5 === 0;
    const last = on && v + 2 > now;
    const c = color(v);
    const r0 = R * (big ? 0.8 : 0.84);
    const r1 = R * 0.97;
    const line = () => {
      g.beginPath();
      g.moveTo(x + Math.cos(a) * r0, y + Math.sin(a) * r0);
      g.lineTo(x + Math.cos(a) * r1, y + Math.sin(a) * r1);
      g.stroke();
    };
    if (on) {
      g.globalAlpha = last ? 0.5 + 0.3 * Math.sin(sec * 6) : 0.3;
      g.strokeStyle = c;
      g.lineWidth = R * (last ? 0.085 : 0.066);
      line();
    }
    g.globalAlpha = on ? 1 : 0.2;
    g.strokeStyle = on ? mix(c, "#ffffff", last ? 0.7 : 0.2) : c;
    g.lineWidth = R * 0.03;
    line();
  }
  g.restore();
  for (const v of [0, 30, 50, 70, 100]) {
    const a = a0 + ((a1 - a0) * v) / 100;
    tag(
      h,
      String(v),
      x + Math.cos(a) * R * 0.68,
      y + Math.sin(a) * R * 0.68 + 5 * u,
      {
        size: 15,
        align: "center",
        a: 0.62,
        space: 0,
      },
    );
  }
}

/** The chase on the map: a radar sweep, range rings, a beam on each target, where storms go. */
function targets(
  h: HudCtx,
  m: Win,
  ts: Target[],
  at: (p: [number, number]) => [number, number],
  TC: string[],
) {
  const { g, u, sec } = h;
  const ring = (t: Target, mi: number) => {
    g.beginPath();
    for (let a = 0; a <= 360; a += 6) {
      const [x, y] = at(away(t, a, mi));
      g[a ? "lineTo" : "moveTo"](x, y);
    }
  };
  ts.slice(0, 2).forEach((t, i) => {
    const c = TC[i];
    if (i === 0) {
      const [x, y] = at([t.lon, t.lat]);
      const turn = (sec * 62) % 360;
      g.save();
      g.globalCompositeOperation = "lighter";
      for (let k = 0; k < 22; k++) {
        const [ax, ay] = at(away(t, turn - k * 3, 50));
        const [bx, by] = at(away(t, turn - (k + 1.15) * 3, 50));
        g.fillStyle = alpha(c, 0.3 * (1 - k / 22) ** 1.6);
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(ax, ay);
        g.lineTo(bx, by);
        g.fill();
      }
      g.restore();
    }
    for (const mi of i ? [25] : [25, 50]) {
      ring(t, mi);
      g.fillStyle = alpha(c, 0.07);
      g.fill();
      g.strokeStyle = "rgba(3,5,12,0.7)";
      g.lineWidth = 6 * u;
      g.stroke();
      g.strokeStyle = alpha(c, mi === 25 ? 0.95 : 0.7);
      g.lineWidth = 2.6 * u;
      g.stroke();
    }
    if (i === 0 && t.motion && t.motion.mph >= 8) {
      const { mph, to } = t.motion;
      const p0 = at([t.lon, t.lat]);
      const p3 = at(away(t, to, mph * 3));
      g.save();
      g.lineCap = "round";
      for (const [col, lw, dash] of [
        ["rgba(3,5,12,0.75)", 9, false],
        ["#ffffff", 3.6, true],
      ] as [string, number, boolean][]) {
        g.setLineDash(dash ? [15 * u, 11 * u] : []);
        g.lineDashOffset = -sec * 46 * u;
        g.strokeStyle = col;
        g.lineWidth = lw * u;
        g.beginPath();
        g.moveTo(...p0);
        g.lineTo(...p3);
        g.stroke();
      }
      g.restore();
      for (let k = 1; k <= 3; k++) {
        const [x, y] = at(away(t, to, mph * k));
        g.fillStyle = "#ffffff";
        g.beginPath();
        g.arc(x, y, 7 * u, 0, 7);
        g.fill();
        g.lineWidth = 3 * u;
        g.strokeStyle = "rgba(3,5,12,0.85)";
        g.stroke();
        if (x > m.x + 20 * u && x < m.x + m.w - 20 * u)
          tag(h, `+${k} H`, x, y + 30 * u, {
            size: 17,
            align: "center",
            space: 0.5,
          });
      }
    }
  });
  ts.slice(0, 2).forEach((t, i) => {
    const c = TC[i];
    const [x, y] = at([t.lon, t.lat]);
    const tall = 118 * u;
    g.save();
    g.globalCompositeOperation = "lighter";
    const beam = g.createLinearGradient(0, y - tall, 0, y);
    beam.addColorStop(0, alpha(c, 0));
    beam.addColorStop(1, alpha(c, 0.85));
    g.fillStyle = beam;
    g.beginPath();
    g.moveTo(x - 5 * u, y);
    g.lineTo(x - 13 * u, y - tall);
    g.lineTo(x + 13 * u, y - tall);
    g.lineTo(x + 5 * u, y);
    g.fill();
    const wave = (sec * 0.7 + i * 0.4) % 1;
    g.strokeStyle = alpha(c, 0.9 * (1 - wave));
    g.lineWidth = 3 * u;
    g.beginPath();
    g.ellipse(x, y, 46 * u * wave, 30 * u * wave, 0, 0, 7);
    g.stroke();
    g.restore();
    glow(g, x, y, 34 * u, c, 0.8, 0.6);
    g.fillStyle = "#fff";
    g.beginPath();
    g.arc(x, y, 5.5 * u, 0, 7);
    g.fill();
    pill(
      h,
      `${i + 1} · ${bare(t.place).replace(/,.*$/, "")}`,
      x,
      y - tall * 0.62,
      mix(c, "#ffffff", 0.2),
      {
        size: 23,
        keep: { x: m.x + 14 * u, y: m.y, w: m.w - 28 * u, h: m.h },
      },
    );
  });
}
