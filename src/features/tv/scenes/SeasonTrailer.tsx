"use client";

import { useEffect, useMemo, useState } from "react";
import { MONTHS, SPRING, VIOLENT, comingSeason } from "@/lib/tornado/season";
import { latOf, lonOf, mosaicUrl } from "@/lib/radar/glide";
import { stepsOf, strong } from "@/lib/radar/night";
import type { Flow } from "@/lib/targetfilm/flow";
import { tvc } from "@/lib/tv/colors";
import { useColors, useFeed, useScene } from "../core";
import {
  GOLD,
  face,
  fit,
  foil,
  glow,
  grain,
  out,
  rnd,
  say,
  setIn,
  shade,
  soft,
  type P,
} from "./poster/kit";
import { Poster } from "./poster/Poster";
import { makeCell, pixels, type Cube } from "./space/cell";
import { framing } from "./space/frame";
import { look, makeStage, noiseTex, unit, type V3 } from "./space/gl";
import { bitmap } from "./space/globe";
import type { makeHouse } from "./space/house";
import { makeOrbit, onGlobe } from "./space/orbit";
import { makeRelief, type Relief } from "./space/relief";
import { makeStorm } from "./space/twister";
import { alpha } from "./video/clip";

export const TRAILER_CLIP = 36;
type Shot = "tower" | "ring" | "funnel" | "under" | "night" | "house";
/** The cut: when each shot starts and ends, what it shows, and which month it counts. */
const CUT: { a: number; b: number; shot: Shot; month?: number }[] = [
  { a: 2.7, b: 6.3, shot: "tower", month: 0 },
  { a: 7.9, b: 11.3, shot: "ring", month: 1 },
  { a: 11.3, b: 14.9, shot: "funnel", month: 2 },
  { a: 14.9, b: 18.1, shot: "under", month: 3 },
  { a: 20.3, b: 24.5, shot: "night" },
  { a: 24.5, b: 28.1, shot: "house" },
  { a: 28.1, b: 28.55, shot: "tower" },
  { a: 28.55, b: 29, shot: "funnel" },
  { a: 29, b: 29.45, shot: "ring" },
  { a: 29.45, b: 29.95, shot: "under" },
];
/** Words on black between the shots. */
const CARDS: { a: number; b: number; lines: string[] }[] = [
  { a: 0.4, b: 2.6, lines: ["Based on thirty years", "of true events"] },
  { a: 6.4, b: 7.8, lines: ["It starts small"] },
  { a: 18.2, b: 20.2, lines: ["Four months", `${SPRING.usual} tornadoes`] },
];
const TITLE = 30.3;
const SUN: V3 = unit([-0.78, 0.42, 0.46]);
/** The night of April 27, 2011: 7 PM to 1 AM Central, every half hour. */
const NIGHT = Array.from({ length: 13 }, (_, i) =>
  Date.UTC(2011, 3, 28, 0, i * 30),
);
const BOX = [2 / 16, 5 / 16, 6 / 16, 7 / 16];
const US = [-126, 50, -66, 24];
const mercY = (lat: number) =>
  0.5 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / (2 * Math.PI);

type World = {
  stage: NonNullable<ReturnType<typeof makeStage>>;
  relief: Relief;
  cell: ReturnType<typeof makeCell>;
  storm: ReturnType<typeof makeStorm>;
  to: (o: number, a: number) => [number, number];
};
type Dark = { orbit: ReturnType<typeof makeOrbit>; bolts: V3[][] };

/**
 * Severe Season Trailer (upgrade 12.4, zzw10:24): a movie trailer for the coming spring. Every
 * number is counted from the Storm Prediction Center's tornado table. The supercell is Dodge City,
 * 2016, the night radar is April 27, 2011; the tornado and the house are drawn.
 */
export default function SeasonTrailer() {
  const ctx = useScene();
  const colors = useColors();
  const gold = tvc(colors, "tv:gold");
  const high = ctx.tier === "high";
  const { data, failed } = useFeed<Cube>(
    "/data/films/dodge-2016.json",
    86_400_000,
  );
  const [world, setWorld] = useState<World | null>(null);
  const [dark, setDark] = useState<Dark | null>(null);
  const [house, setHouse] = useState<ReturnType<typeof makeHouse> | null>(null);
  /** The two extra shots are tried once; the film runs without them if they can't be had. */
  const [tried, setTried] = useState(0);
  const [bad, setBad] = useState(false);
  const [season] = useState(() => comingSeason(Date.now()));

  useEffect(() => {
    if (!data) return;
    const stop = new AbortController();
    const stage = makeStage();
    let relief: Relief | null = null;
    let home: ReturnType<typeof makeHouse> | null = null;
    // A slow radar archive holds the film up for twenty seconds at most.
    const enough = setTimeout(() => setTried(2), 20_000);
    const done = () => !stop.signal.aborted && setTried((n) => n + 1);
    (async () => {
      if (!stage) throw new Error("no 3D here");
      const [lon, lat] = [-100.05, 37.55];
      const near: { x: number; z: number; max: number }[] = [];
      for (let x = -24; x <= 24; x += 8)
        for (let z = -20; z <= 32; z += 8) near.push({ x, z, max: 10 });
      for (let i = 0; i < 6; i++)
        near.push({ x: -10 + i * 2.4, z: 2 + i * 1.6, max: high ? 13 : 12 });
      const [sheet, r] = await Promise.all([
        pixels("/data/films/dodge-2016.webp", stop.signal),
        makeRelief(
          stage.gl,
          { lon, lat, reach: 170, near, min: 7, photo: true, stretch: 1 },
          stop.signal,
        ),
      ]);
      relief = r;
      if (stop.signal.aborted) return;
      const noise = noiseTex(stage.gl);
      const cell = makeCell(stage.gl, data, sheet, noise, SUN, high ? 72 : 46);
      setWorld({
        stage,
        relief: r,
        cell,
        storm: makeStorm(stage.gl, noise),
        to: framing(lon, lat).to,
      });
      (async () => {
        const { putTogether, wayBetween, canGlide } =
          await import("@/features/radar/glide/helper");
        if (!canGlide()) return;
        const [w, us, ...got] = await Promise.all([
          bitmap("/data/films/night.webp", stop.signal),
          bitmap("/data/films/us-night.webp", stop.signal),
          ...NIGHT.map((t) =>
            putTogether({
              urls: Array.from({ length: 8 }, (_, i) =>
                mosaicUrl(t, 4, 2 + (i % 4), 5 + Math.floor(i / 4)),
              ),
              nx: 4,
              ny: 2,
              kind: "ink",
            }).catch(() => null),
          ),
        ]);
        const ok = got.flatMap((f) => (f ? [f] : []));
        if (ok.length < 7) return;
        const flows: (Flow | null)[] = await Promise.all(
          ok.map((a, i) =>
            ok[i + 1]
              ? wayBetween(a.cells, ok[i + 1].cells, 13).catch(() => null)
              : null,
          ),
        );
        if (stop.signal.aborted) return;
        const frames = ok.map(stepsOf);
        const orbit = makeOrbit(
          stage.gl,
          { world: w, us },
          frames,
          flows,
          noise,
          BOX,
          [
            (US[0] + 180) / 360,
            mercY(US[1]),
            (US[2] + 180) / 360,
            mercY(US[3]),
          ],
        );
        const bolts = frames.map((f) =>
          strong(f).map((s) =>
            onGlobe(
              lonOf(BOX[0] + s.x * (BOX[2] - BOX[0])),
              latOf(BOX[1] + s.y * (BOX[3] - BOX[1])),
              1.009,
            ),
          ),
        );
        setDark({ orbit, bolts });
      })()
        .catch(() => {})
        .finally(done);
      // A second drawing surface is more than a small phone should carry.
      if (!high) return done();
      import("./space/house")
        .then((m) => {
          if (stop.signal.aborted) return;
          home = m.makeHouse(true, 2.4, 0);
          setHouse(home);
        })
        .catch(() => {})
        .finally(done);
    })().catch(() => !stop.signal.aborted && setBad(true));
    return () => {
      stop.abort();
      clearTimeout(enough);
      setWorld(null);
      setDark(null);
      setHouse(null);
      setTried(0);
      relief?.end();
      home?.end();
      stage?.end();
    };
  }, [data, high]);

  const shoot = useMemo(() => {
    if (!world || !data) return null;
    const { stage, relief, cell, storm, to } = world;
    const n = data.steps.length - 1;
    const q = high ? 0.85 : 0.6;
    return (p: P, shot: Shot, k: number, t: number) => {
      const { W, H, wide } = p;
      if (shot === "house" && house) {
        // From the first boards lifting off to the walls going.
        house.draw(
          2.4 * (2.05 + 1.35 * k),
          W * p.px * 0.86,
          H * p.px * 0.86,
          wide,
        );
        return house.canvas;
      }
      stage.size(W * p.px * q, H * p.px * q);
      const beat = (t * 0.83 + 0.1) % 1.1;
      const flash =
        beat < 0.3 ? Math.max(0, Math.sin(beat * 50)) * (1 - beat / 0.3) : 0;
      if (shot === "night" && dark) {
        const at = k * (dark.bolts.length - 1);
        const [lon, lat] = [-88 + 2 * k, 34.4];
        const eye = onGlobe(
          lon - 13 + 16 * k,
          lat - (wide ? 20 : 21),
          1.3 - 0.05 * k,
        );
        const v = look(
          eye,
          onGlobe(lon, lat + (wide ? 3 : 1.5), 1),
          wide ? 42 : 46,
          W / H,
          { near: 0.01, far: 20 },
        );
        const flashes = Array.from({ length: 4 }, (_, j) => {
          const s = (t + j * 0.21) / (0.46 + j * 0.09);
          const r = rnd(Math.floor(s) * 13 + j * 101);
          const spots = dark.bolts[Math.floor(at)];
          const e = s % 1;
          return spots.length && e < 0.5
            ? {
                p: spots[Math.floor(r() * spots.length)],
                a: Math.exp(-e * 8) * (0.6 + 0.4 * Math.cos(e * 60)),
              }
            : null;
        }).flatMap((x) => (x ? [x] : []));
        dark.orbit.draw(v, {
          at,
          t,
          dawn: 0,
          cloud: 1,
          steps: high ? 36 : 18,
          moon: unit(onGlobe(-150, 34)),
          sun: unit(onGlobe(90, 0)),
          flashes,
        });
        return stage.canvas;
      }
      if (shot === "funnel" || shot === "house" || shot === "night") {
        const [x, z] = [-3 + k * 0.7, 4 - k * 0.5];
        const at: V3 = [x, relief.heightAt(x, z), z];
        const a = 0.5 + 0.28 * k;
        const far = shot === "funnel" ? 2.7 - 0.8 * k : 4.2;
        const eye: V3 = [x + Math.sin(a) * far, 0, z + Math.cos(a) * far];
        eye[1] = relief.heightAt(eye[0], eye[2]) + 0.09 + 0.05 * k;
        const v = look(
          eye,
          [x + 0.12, at[1] + 0.52, z],
          wide ? 50 : 60,
          W / H,
          { near: 0.02, far: 320, roll: Math.sin(t * 0.9) * 0.02 },
        );
        const light: V3 = [Math.sin(a + 2.5), 0.3, Math.cos(a + 2.5)];
        const o = {
          at,
          wide: 0.24 + 0.05 * k,
          dust: 1,
          go: 1,
          light,
          hot: [0.95, 0.68, 0.36] as V3,
          haze: [0.2, 0.26, 0.27] as V3,
          dark: [0.026, 0.038, 0.046] as V3,
          soil: [0.32, 0.2, 0.12] as V3,
          base: 1.3,
          flash,
          rain: 0.7,
          t: t * 1.25,
          fogKm: 22,
        };
        storm.sky(v, o);
        relief.draw(v, {
          sun: [light[0] * 0.8, 0.5, light[2] * 0.8],
          sunC: [1, 0.8, 0.54],
          sky: [0.4, 0.5, 0.54],
          fog: [0.2, 0.26, 0.27],
          fogHot: [0.98, 0.72, 0.4],
          fogKm: 22,
          relief: 0.55,
          flash: flash * 0.5,
          sat: 0.66,
          gain: 0.85,
        });
        storm.funnel(v, o);
        return stage.canvas;
      }
      // The Dodge City supercell: going up, full grown, and from underneath.
      const under = shot === "under";
      const scan =
        shot === "tower"
          ? n * (0.2 + 0.22 * k)
          : shot === "ring"
            ? n * (0.62 + 0.14 * k)
            : n * (0.8 + 0.12 * k);
      const [s0, s1] = [
        data.steps[Math.floor(scan)],
        data.steps[Math.min(n, Math.floor(scan) + 1)],
      ];
      const [ox, oz] = to(
        s0.lon + (s1.lon - s0.lon) * (scan % 1),
        s0.lat + (s1.lat - s0.lat) * (scan % 1),
      );
      const up: V3 = [-9.5, 0, 9];
      const gy = relief.heightAt(ox + up[0], oz + up[2]);
      const a = shot === "tower" ? 2.35 - 0.12 * k : 1.98 - 0.3 * k;
      const dist = shot === "tower" ? 40 - 6 * k : 58 - 10 * k;
      const eye: V3 = under
        ? [ox + up[0] + 6.4 - 1.5 * k, 0, oz + up[2] + 8 - 0.8 * k]
        : [
            ox - 4 + Math.sin(a) * dist,
            gy + (shot === "tower" ? 1.7 : 5),
            oz + 2 - Math.cos(a) * dist,
          ];
      if (under) eye[1] = relief.heightAt(eye[0], eye[2]) + 0.28;
      const aim: V3 = under
        ? [ox + up[0], gy + 1.75, oz + up[2]]
        : [ox - 4, gy + (shot === "tower" ? 7 : 8.4), oz + 2];
      const v = look(eye, aim, wide ? 46 : under ? 64 : 53, W / H, {
        near: 0.05,
        far: 420,
        roll: Math.sin(t * 0.7) * 0.012,
      });
      const dim = under ? 0.62 : 0.9;
      const warm = under ? 0.55 : 1;
      cell.sky(v, dim);
      relief.draw(v, {
        sun: SUN,
        sunC: [1.12 * dim * warm, 0.94 * dim * warm, 0.7 * dim * warm],
        sky: [0.5 * dim, 0.58 * dim, 0.68 * dim],
        fog: [0.6 * dim, 0.66 * dim, 0.73 * dim],
        fogHot: [dim, 0.78 * dim, 0.5 * dim],
        fogKm: 74,
        relief: 0.8,
        sat: 0.9,
        gain: 1.05,
        flash: under ? flash * 0.14 : 0,
      });
      const which = Math.floor((t * 0.83) / 1.1);
      cell.storm(
        v,
        {
          scan,
          at: [ox, gy, oz],
          sun: SUN,
          t,
          base: 1.45,
          puff: shot === "tower" ? 1.2 * (1 - k * 0.5) : 0,
          tower: shot === "tower" ? 0.45 + 0.5 * k : 1,
          wall: under ? 1 : 0.6,
          puffAt: [-17, 0, 9],
          up,
          echo: 1,
          flash,
          bolt: [
            -3 + Math.sin(which * 2.7) * 7,
            5.5 + Math.sin(which * 1.9) * 2.5,
            -1 + Math.cos(which * 3.1) * 6,
          ],
          fogKm: 150,
        },
        high ? 0.6 : 0.5,
      );
      return stage.canvas;
    };
  }, [world, dark, house, data, high]);

  const draw = (p: P) => {
    if (!shoot) return;
    const { g, W, H, wide } = p;
    const t = p.t % (TRAILER_CLIP + 0.001);
    const story = H / W > 1.5;
    const bar = Math.round(H * (story ? 0.2 : wide ? 0.115 : 0.12));
    const M = wide ? 110 : 64;
    const tw = W - M * 2;
    const roman = face(p, 700, "roman");
    g.fillStyle = "#000";
    g.fillRect(0, 0, W, H);

    const cut = CUT.find((c) => t >= c.a && t < c.b);
    if (cut) {
      const k = (t - cut.a) / (cut.b - cut.a);
      const pic = shoot(p, cut.shot, k, t);
      // Every shot leans in a little; each cut lands with a small push.
      const push = 1.02 + 0.03 * k + 0.05 * Math.exp(-(t - cut.a) * 9);
      const fade =
        cut.a === 2.7 || cut.a === 7.9 || cut.a === 20.3
          ? soft(t, cut.a, 0.5)
          : 1;
      g.save();
      g.globalAlpha = fade;
      g.translate(W / 2, H / 2);
      g.scale(push, push);
      g.drawImage(pic, -W / 2, -H / 2, W, H);
      g.restore();
      // The film look: teal in the shadows, amber in the light.
      g.save();
      g.globalCompositeOperation = "soft-light";
      const tone = g.createLinearGradient(0, 0, 0, H);
      tone.addColorStop(0, "rgba(10,60,74,.6)");
      tone.addColorStop(0.55, "rgba(140,90,40,.2)");
      tone.addColorStop(1, "rgba(6,34,46,.62)");
      g.fillStyle = tone;
      g.fillRect(0, 0, W, H);
      g.restore();
      const hit = Math.exp(-(t - cut.a) * 16);
      if (fade === 1 && hit > 0.03) {
        g.fillStyle = `rgba(235,244,255,${0.55 * hit})`;
        g.fillRect(0, 0, W, H);
      }
      shade(g, { x: 0, y: H * 0.52, w: W, h: H * 0.48 - bar }, [
        [0, "rgba(0,0,0,0)"],
        [1, "rgba(0,0,0,.78)"],
      ]);
      const base = H - bar - (wide ? 54 : 74);
      if (cut.month !== undefined) {
        const m = MONTHS[cut.month];
        const on = out(t, cut.a + 0.25, 0.4);
        const n = Math.round(m.usual * soft(t, cut.a + 0.3, 1.3));
        say(p, m.name, W / 2, base - 104, {
          size: fit(g, m.name, roman, tw * 0.8, wide ? 150 : 142),
          kind: "roman",
          weight: 700,
          align: "center",
          a: on,
          track: 6,
          glow: "rgba(0,0,0,.8)",
          blur: 24,
        });
        say(p, `${n} tornadoes in a usual year`, W / 2, base - 30, {
          size: 42,
          weight: 700,
          align: "center",
          a: on,
          color: gold,
          glow: "rgba(0,0,0,.9)",
          blur: 12,
        });
      }
      const fact =
        cut.shot === "night" && cut.b - cut.a > 1
          ? {
              big: "APRIL 27, 2011",
              line: "More than 200 tornadoes in one day",
            }
          : cut.shot === "house" && cut.b - cut.a > 1
            ? {
                big: "THREE IN FOUR",
                line: `of the strongest tornadoes strike from March through June`,
              }
            : null;
      if (fact) {
        const on = out(t, cut.a + 0.35, 0.45);
        say(p, fact.big, W / 2, base - 92, {
          size: fit(g, fact.big, roman, tw, wide ? 124 : 106),
          kind: "roman",
          weight: 700,
          align: "center",
          a: on,
          glow: "rgba(0,0,0,.85)",
          blur: 24,
        });
        const l = setIn(
          g,
          fact.line,
          face(p, 700),
          { w: tw * 0.94, h: 92 },
          { max: 42, min: 28, lead: 1.1 },
        );
        l.lines.forEach((s, j) =>
          say(p, s, W / 2, base - 36 + j * l.lead, {
            size: l.size,
            weight: 700,
            align: "center",
            a: on,
            color: gold,
            glow: "rgba(0,0,0,.9)",
            blur: 12,
          }),
        );
      }
    }

    const card = CARDS.find((c) => t >= c.a && t < c.b);
    if (card) {
      const len = card.b - card.a;
      const a = soft(t, card.a, 0.45) * (1 - soft(t, card.b - 0.4, 0.4));
      const grow = 1 + ((t - card.a) / len) * 0.045;
      g.save();
      g.translate(W / 2, H / 2);
      g.scale(grow, grow);
      glow(g, 0, 0, W * 0.5, gold, 0.1 * a);
      const lead = wide ? 104 : 88;
      card.lines.forEach((s, j) => {
        const S = s.toUpperCase();
        say(p, S, 0, (j - (card.lines.length - 1) / 2) * lead + 24, {
          size: fit(g, S, roman, tw * 0.92, wide ? 84 : 68),
          kind: "roman",
          weight: 700,
          align: "center",
          a,
          color:
            j === card.lines.length - 1 && card.lines.length > 1 ? gold : p.ink,
        });
      });
      g.restore();
    }

    if (t >= TITLE - 0.1) {
      const s = t - TITLE;
      const on = soft(t, TITLE, 0.5);
      const y = H * (story ? 0.46 : wide ? 0.5 : 0.47);
      // A light crosses behind the title, as a lens does.
      const x = W * (-0.1 + 1.2 * soft(t, TITLE, 3.4));
      g.save();
      g.globalCompositeOperation = "lighter";
      glow(
        g,
        x,
        y - 40,
        W * 0.42,
        "#6fb2ff",
        0.34 * on * (1 - soft(t, TITLE + 2.6, 1)),
      );
      glow(g, W / 2, y - 30, W * 0.62, gold, 0.16 * on);
      const beam = g.createLinearGradient(x - W * 0.7, 0, x + W * 0.7, 0);
      beam.addColorStop(0, "rgba(110,170,255,0)");
      beam.addColorStop(
        0.5,
        `rgba(190,220,255,${0.75 * on * (1 - soft(t, TITLE + 2.6, 1))})`,
      );
      beam.addColorStop(1, "rgba(110,170,255,0)");
      g.fillStyle = beam;
      g.fillRect(0, y - 42, W, 3);
      g.restore();
      const grow = 1.1 - 0.1 * out(t, TITLE, 1.1) + s * 0.004;
      g.save();
      g.translate(W / 2, y);
      g.scale(grow, grow);
      const top = "SEVERE SEASON";
      const size = fit(g, top, roman, tw, wide ? 170 : 124);
      say(p, top, 0, -size * 0.22, {
        size,
        kind: "roman",
        weight: 700,
        align: "center",
        a: on,
        color: foil(g, -size * 0.22, size, GOLD),
        glow: "rgba(0,0,0,.9)",
        blur: 18,
      });
      const yr = wide ? 210 : 230;
      say(p, `${season.year}`, 0, yr * 0.78, {
        size: yr,
        kind: "roman",
        weight: 700,
        align: "center",
        a: soft(t, TITLE + 0.5, 0.6),
        color: foil(g, yr * 0.78, yr, GOLD),
        glow: "rgba(0,0,0,.9)",
        blur: 18,
      });
      g.restore();
      const a2 = out(t, TITLE + 1.4, 0.5);
      const low = y + (wide ? 214 : 262);
      say(
        p,
        season.on ? "NOW SHOWING, COAST TO COAST" : "COMING TO A SKY NEAR YOU",
        W / 2,
        low,
        {
          size: fit(g, "COMING TO A SKY NEAR YOU", face(p, 700), tw * 0.9, 50),
          weight: 700,
          align: "center",
          a: a2,
          track: 2,
        },
      );
      const l = season.on
        ? "March through June"
        : `March 1 · ${season.days === 1 ? "tomorrow" : `${season.days} days away`}`;
      say(p, l, W / 2, low + 56, {
        size: 38,
        weight: 700,
        align: "center",
        a: out(t, TITLE + 1.9, 0.5),
        color: gold,
      });
      say(p, "Know your safe place before opening day.", W / 2, low + 116, {
        size: 30,
        weight: 600,
        kind: "body",
        align: "center",
        a: out(t, TITLE + 2.5, 0.6),
        color: alpha(p.ink, 0.82),
      });
    }
    grain(g, { x: 0, y: 0, w: W, h: H }, 0.07);
    if (cut) {
      g.fillStyle = "#000";
      g.fillRect(0, 0, W, bar);
      g.fillRect(0, H - bar, W, bar);
    }
  };

  return (
    <Poster
      ready={!!shoot && tried >= 2}
      draw={draw}
      settle={TITLE + 4}
      words={{
        kick: "Movie trailer",
        title: `Severe Season ${season.year}`,
        sub: "Counts are from the Storm Prediction Center's tornado table, 1996 to 2025. The storm is Dodge City, May 24, 2016; the night radar is April 27, 2011. The tornado and the house are drawn.",
        lines: [
          ...MONTHS.map(
            (m) =>
              `${m.name[0]}${m.name.slice(1).toLowerCase()}: ${m.usual} tornadoes in a usual year`,
          ),
          `March through June: ${SPRING.usual} in a usual year, ${SPRING.last.toLocaleString("en-US")} in ${SPRING.lastYear}`,
          `${VIOLENT.spring} of ${VIOLENT.all} EF4 and EF5 tornadoes since 1996 came in those four months`,
        ],
      }}
      empty={
        bad || failed ? (
          <>
            <b>This device can’t play the trailer</b>
            <span>It needs 3D graphics. Try the Server option.</span>
          </>
        ) : undefined
      }
    />
  );
}
