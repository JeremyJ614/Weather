"use client";

import { useEffect, useMemo, useState } from "react";
import { along, flightOf, type Flight, type FlyFile } from "@/lib/tornado/fly";
import { tvc } from "@/lib/tv/colors";
import { useColors, useFeed, useScene } from "../core";
import {
  GOLD,
  face,
  fit,
  foil,
  glow,
  lay,
  mixHex,
  out,
  say,
  setIn,
  shade,
  soft,
  tagline,
  vignette,
  type P,
} from "./poster/kit";
import { Poster } from "./poster/Poster";
import { look, makeStage, noiseTex, rgb, type V3 } from "./space/gl";
import { makeRelief, ribbon, type Relief } from "./space/relief";
import { makeBeams, makeStorm, type StormLook } from "./space/twister";
import { alpha } from "./video/clip";

/** Seconds: the look from above, the flight, and the end card. */
const OVER = 3.4;
const FLY = 17;
const END = 4.6;
export const FLY_CLIP = OVER + FLY + END;
const LIFT = 1.5;

type World = {
  relief: Relief;
  storm: ReturnType<typeof makeStorm>;
  beams: ReturnType<typeof makeBeams>;
  scar: ReturnType<typeof ribbon>;
  stage: NonNullable<ReturnType<typeof makeStage>>;
};

/** Plain words for a survey's note: "One- or Two-Family Residences", "All walls collapsed". */
export function plainDamage(what: string, how: string) {
  const w = /one- or two-family/i.test(what)
    ? "House"
    : /manufactured|mobile/i.test(what)
      ? "Mobile home"
      : /apartment|condo/i.test(what)
        ? "Apartments"
        : /tree/i.test(what)
          ? "Trees"
          : /school/i.test(what)
            ? "School"
            : /strip mall|mall/i.test(what)
              ? "Shopping center"
              : /retail/i.test(what)
                ? "Store"
                : /barn|farm/i.test(what)
                  ? "Barn"
                  : /tower/i.test(what)
                    ? "Tower"
                    : /low-rise|professional|institutional|mid-rise/i.test(what)
                      ? "Building"
                      : what.split(/[[(]/)[0].trim();
  let h = how
    .split(/[;(]/)[0]
    .trim()
    .replace(
      /engineered and\/or well constructed residence/i,
      "a well built house",
    )
    .replace(/most walls collapsed, except.*/i, "Only small inside rooms left")
    .replace(/trees debarked.*/i, "Bark stripped, only stubs left")
    .replace(/^destruction of a well built house.*/i, "Swept clean");
  if (h.length > 58) h = `${h.slice(0, 58).replace(/[\s,]+\S*$/, "")}`;
  return [w, h] as const;
}

/**
 * Tornado Fly-Along (upgrade 12.3, zzw10:1): the exact surveyed track of a famous tornado, flown
 * behind it over the real fields and towns, with every beam of light a place NOAA's teams rated.
 */
export default function FlyAlong() {
  const ctx = useScene();
  const colors = useColors();
  const id = /^[a-z-]+\d{4}$/.test(String(ctx.opt.storm))
    ? String(ctx.opt.storm)
    : "moore-2013";
  const { data, failed } = useFeed<FlyFile>(`/data/fly/${id}.json`, 86_400_000);
  const flight = useMemo<Flight | null>(
    () => (data?.id === id ? flightOf(data) : null),
    [data, id],
  );
  const [world, setWorld] = useState<World | null>(null);
  const [flat, setFlat] = useState(false);
  const low = ctx.tier !== "high";
  const ef = useMemo(
    () =>
      [0, 1, 2, 3, 4, 5].map((n) => tvc(colors, `tv:vs:ef${Math.min(4, n)}`)),
    [colors],
  );
  const gold = tvc(colors, "tv:gold");

  useEffect(() => {
    if (!flight) return;
    const stop = new AbortController();
    const stage = makeStage();
    let relief: Relief | null = null;
    (async () => {
      if (!stage) throw new Error("no 3D here");
      const near: { x: number; z: number; max: number }[] = [];
      for (let s = flight.from - 3; s <= flight.to + 1; s += 0.6)
        near.push({
          x: along(flight.x, flight.s, s),
          z: along(flight.z, flight.s, s),
          max: low ? 13 : 14,
        });
      relief = await makeRelief(
        stage.gl,
        {
          lon: (flight.frame.mx - 0.5) * 360,
          lat:
            (Math.atan(Math.sinh(Math.PI * (1 - 2 * flight.frame.my))) * 180) /
            Math.PI,
          reach: 110,
          near,
          min: 9,
          photo: true,
          stretch: LIFT,
        },
        stop.signal,
      );
      const { gl } = stage;
      const ground = (x: number, z: number) => relief!.heightAt(x, z);
      const f = flight.file;
      // The scar: as wide as the survey found it, in the color of the damage.
      const rows: number[] = [];
      for (let s = flight.from; s <= flight.to; s += 0.08) {
        const x = along(flight.x, flight.s, s);
        const z = along(flight.z, flight.s, s);
        const dx =
          along(flight.x, flight.s, s + 0.12) -
          along(flight.x, flight.s, s - 0.12);
        const dz =
          along(flight.z, flight.s, s + 0.12) -
          along(flight.z, flight.s, s - 0.12);
        const l = Math.hypot(dx, dz) || 1;
        const half = Math.max(0.05, along(f.w, flight.s, s) / 200);
        const c = rgb(ef[Math.round(along(f.e, flight.s, s))]);
        for (const k of [-1, 1]) {
          const px = x + (dz / l) * half * k;
          const pz = z - (dx / l) * half * k;
          rows.push(
            px,
            ground(px, pz) + 0.012,
            pz,
            c[0] ** 2,
            c[1] ** 2,
            c[2] ** 2,
            0.62,
            k,
            s,
          );
        }
      }
      const scar = ribbon(gl);
      scar.fill(new Float32Array(rows));
      const pts: number[] = [];
      for (let i = 0; i < f.pts.length; i += 3) {
        const s = f.pts[i] / 100;
        if (s < flight.from || s > flight.to) continue;
        const dx =
          along(flight.x, flight.s, s + 0.1) -
          along(flight.x, flight.s, s - 0.1);
        const dz =
          along(flight.z, flight.s, s + 0.1) -
          along(flight.z, flight.s, s - 0.1);
        const l = Math.hypot(dx, dz) || 1;
        // Left of the path, seen along the way it moved.
        const m = f.pts[i + 1] / 1000;
        const x = along(flight.x, flight.s, s) + (dz / l) * m;
        const z = along(flight.z, flight.s, s) - (dx / l) * m;
        const c = rgb(ef[f.pts[i + 2]]);
        pts.push(
          x,
          ground(x, z),
          z,
          0.08 + f.pts[i + 2] * 0.075,
          c[0] ** 1.6,
          c[1] ** 1.6,
          c[2] ** 1.6,
          s,
        );
      }
      const beams = makeBeams(gl);
      beams.fill(new Float32Array(pts));
      const storm = makeStorm(gl, noiseTex(gl));
      if (!stop.signal.aborted) setWorld({ relief, storm, beams, scar, stage });
    })().catch(() => !stop.signal.aborted && setFlat(true));
    return () => {
      stop.abort();
      setWorld(null);
      relief?.end();
      stage?.end();
    };
  }, [flight, low, ef]);

  const f = flight?.file;
  const day = f
    ? new Date(f.t0 * 1000).toLocaleDateString("en-US", {
        timeZone: f.tz,
        month: "long",
        day: "numeric",
        year: "numeric",
      })
    : "";
  const clock = (t: number) =>
    f
      ? new Date(t * 1000).toLocaleTimeString("en-US", {
          timeZone: f.tz,
          hour: "numeric",
          minute: "2-digit",
        })
      : "";
  const wide = f
    ? f.width >= 1200
      ? `${(f.width / 1609).toFixed(1).replace(/\.0$/, "")} ${f.width / 1609 >= 1.05 ? "miles" : "mile"} wide`
      : `${(Math.round(f.width / 0.9144 / 50) * 50).toLocaleString("en-US")} yards wide`
    : "";

  const draw = (p: P) => {
    if (!world || !flight || !f) return;
    const { g, W, H, tall, wide: land } = p;
    const t = p.t % (FLY_CLIP + 0.001);
    const { relief, storm, beams, scar, stage } = world;
    const k = Math.min(1, Math.max(0, (t - OVER * 0.55) / (FLY + OVER * 0.45)));
    const s = flight.at(k);
    const X = (v: number) => along(flight.x, flight.s, v);
    const Z = (v: number) => along(flight.z, flight.s, v);
    const tx = X(s);
    const tz = Z(s);
    const at: V3 = [tx, relief.heightAt(tx, tz), tz];
    const w = Math.min(
      0.44,
      Math.max(0.06, (along(f.w, flight.s, s) / 100) * 0.32),
    );
    // The camera follows on a smoothed line, so it never twitches with the path.
    const gap = 1.75 + w * 5;
    const mean = (fn: (v: number) => number, c: number, r: number) => {
      let a = 0;
      for (let i = -4; i <= 4; i++)
        a += fn(c + (i / 4) * r) * (5 - Math.abs(i));
      return a / 25;
    };
    const before = s - flight.from < gap + 1;
    const dirX = X(flight.from + 1.2) - X(flight.from);
    const dirZ = Z(flight.from + 1.2) - Z(flight.from);
    const dl = Math.hypot(dirX, dirZ) || 1;
    const back =
      (fn: (v: number) => number, d: number, v0: number) => (v: number) =>
        v < flight.from ? v0 + (d / dl) * (v - flight.from) : fn(v);
    const bx = back(X, dirX, X(flight.from));
    const bz = back(Z, dirZ, Z(flight.from));
    const sway = Math.sin(t * 0.33) * (before ? 0.4 : 0.75);
    const cx0 = mean(bx, s - gap, 1.4);
    const cz0 = mean(bz, s - gap, 1.4);
    const ax = tx - cx0;
    const az = tz - cz0;
    const al = Math.hypot(ax, az) || 1;
    const cx = cx0 + (-az / al) * sway;
    const cz = cz0 + (ax / al) * sway;
    let top = 0;
    for (let i = 0; i < 6; i++)
      top = Math.max(
        top,
        relief.heightAt(cx + ax * i * 0.13, cz + az * i * 0.13),
      );
    const fly: V3 = [cx, top + 0.3 + 0.07 * Math.sin(t * 0.5), cz];
    // First the whole stretch from high up, then down behind the tornado.
    const dive = soft(t, 0.9, OVER - 0.3);
    const rise = soft(t, OVER + FLY - 0.3, END - 1);
    const hi = Math.max(1 - dive, rise * 0.5);
    const mx = (X(flight.from) + X(flight.to)) / 2;
    const mz = (Z(flight.from) + Z(flight.to)) / 2;
    const span = flight.to - flight.from;
    const over: V3 = [mx + span * 0.04, 9 + span * 0.62, mz + span * 0.95];
    const mix = (a: V3, b: V3, m: number): V3 => [
      a[0] + (b[0] - a[0]) * m,
      a[1] * Math.pow(b[1] / a[1], m),
      a[2] + (b[2] - a[2]) * m,
    ];
    const eye =
      rise > 0
        ? mix(fly, [cx - ax * 1.7, fly[1] + 2.6, cz - az * 1.7], rise)
        : mix(fly, over, 1 - dive);
    const aim: V3 = [
      tx + (mx - tx) * (1 - dive),
      at[1] + 0.42 * (1 - hi),
      tz + (mz - tz) * (1 - dive),
    ];
    const v = look(eye, aim, land ? 50 : 62, W / H, {
      near: 0.03,
      far: 320,
      roll: Math.sin(t * 0.4) * 0.012,
    });
    // Lightning: a few quick pulses at set moments, the same on every take.
    const beat = (t * 0.61 + 0.2) % 1.7;
    const flash =
      beat < 0.34
        ? Math.max(0, Math.sin(beat * 46)) * (1 - beat / 0.34) * 0.9
        : 0;
    const lightA = Math.atan2(az, ax) + 0.75;
    const storms: StormLook = {
      at,
      wide: w,
      dust: 0.35 + 0.65 * Math.min(1, along(f.e, flight.s, s) / 3),
      go: soft(k, 0, 0.03) * (1 - soft(t, OVER + FLY + 0.2, 1.8)),
      light: [Math.cos(lightA), 0.3, Math.sin(lightA)],
      hot: [0.86, 0.72, 0.46],
      haze: [0.2, 0.27, 0.28],
      dark: [0.028, 0.042, 0.05],
      soil: [0.3, 0.2, 0.12],
      base: 1.35,
      flash,
      rain: 0.85,
      t,
      fogKm: 24 + Math.max(1 - dive, 0) * 62 + rise * 12,
    };
    const q = low ? 0.62 : 0.85;
    stage.size(W * p.px * q, H * p.px * q);
    storm.sky(v, storms);
    relief.draw(v, {
      sun: [storms.light[0] * 0.8, 0.52, storms.light[2] * 0.8],
      sunC: [1.0, 0.86, 0.62],
      sky: [0.42, 0.52, 0.56],
      fog: [0.2, 0.27, 0.28],
      fogHot: [0.92, 0.77, 0.5],
      fogKm: storms.fogKm,
      relief: 0.55,
      flash: flash * 0.5,
      sat: 0.66,
      gain: 0.86,
    });
    // The whole path glows from above, then it is laid down again as the tornado passes.
    if (dive < 1)
      scar.draw(v, flight.from + span * soft(t, 0.2, 1.3), 3 * (1 - dive), 400);
    scar.draw(v, s, 1 + rise * 1.4, storms.fogKm);
    beams.draw(v, s, storms.fogKm);
    storm.funnel(v, storms);
    g.drawImage(stage.canvas, 0, 0, W, H);

    // ---- the words over it
    const M = land ? 72 : 60;
    lay(p, "frame", `${W}${H}`, (c) => {
      vignette(c, W, H, 0.62);
      shade(c, { x: 0, y: 0, w: W, h: H * 0.34 }, [
        [0, "rgba(4,8,12,.86)"],
        [0.5, "rgba(4,8,12,.42)"],
        [1, "rgba(4,8,12,0)"],
      ]);
      shade(c, { x: 0, y: H * 0.62, w: W, h: H * 0.38 }, [
        [0, "rgba(4,8,12,0)"],
        [0.55, "rgba(4,8,12,.66)"],
        [1, "rgba(4,8,12,.94)"],
      ]);
    });
    const story = H / W > 1.5;
    const topY = story ? 170 : 84;
    const small = soft(t, OVER - 0.4, 0.8);
    const hw = land ? W * 0.5 : W - M * 2;
    const nm = f.name.toUpperCase();
    const big = fit(g, nm, face(p), hw, land ? 170 : 190);
    const size = big * (1 - 0.46 * small);
    const e0 = out(t, 0.1, 0.6);
    g.save();
    g.globalAlpha = e0;
    g.fillStyle = gold;
    g.fillRect(M, topY - 19, 34, 6);
    tagline(p, `${day} · ${f.state}`, M + 50, topY, { color: gold, size: 25 });
    g.restore();
    const ny = topY + 16 + size * 0.82;
    say(p, nm, M, ny + (1 - e0) * 60, {
      size,
      a: e0,
      glow: "rgba(0,0,0,.8)",
      blur: 22,
    });
    const c5 = ef[f.ef];
    const badge = `EF${f.ef}`;
    const bs = size * 0.86;
    const e1 = out(t, 0.45, 0.6);
    say(p, badge, M, ny + 14 + bs * 0.82, {
      size: bs,
      a: e1,
      color: foil(g, ny + 14 + bs * 0.82, bs, [
        mixHex(c5, "#ffffff", 0.72),
        c5,
        mixHex(c5, "#000000", 0.35),
      ]),
      glow: "rgba(0,0,0,.7)",
      blur: 16,
    });
    g.font = face(p)(bs);
    const bw = g.measureText(badge).width;
    say(p, `${f.wind} mph`, M + bw + 24, ny + 14 + bs * 0.44, {
      size: bs * 0.42,
      weight: 700,
      a: e1,
      glow: "rgba(0,0,0,.8)",
      blur: 14,
    });
    say(p, wide, M + bw + 24, ny + 14 + bs * 0.82, {
      size: bs * 0.33,
      weight: 700,
      a: e1,
      color: alpha(p.ink, 0.86),
      glow: "rgba(0,0,0,.8)",
      blur: 14,
    });

    // ---- the strip along the bottom: the path, its strength, and where it is now
    const on = out(t, OVER - 0.2, 0.7) * (1 - soft(t, OVER + FLY + 0.3, 0.6));
    const by = H - (story ? 250 : tall ? 104 : 88);
    if (on > 0) {
      g.save();
      g.globalAlpha = on;
      const x0 = M;
      const x1 = W - M;
      const at1 = (v: number) =>
        x0 + ((x1 - x0) * (v - flight.from)) / (flight.to - flight.from);
      const N = 90;
      for (let i = 0; i < N; i++) {
        const a = flight.from + ((flight.to - flight.from) * i) / N;
        const lv = Math.round(along(f.e, flight.s, a));
        const h = 5 + Math.min(26, along(f.w, flight.s, a) / 5.5);
        g.fillStyle = a <= s ? ef[lv] : alpha(p.ink, 0.2);
        g.fillRect(at1(a), by - h, (x1 - x0) / N - 2, h);
      }
      const xx = at1(s);
      glow(g, xx, by - 12, 60, "#ffffff", 0.5);
      g.fillStyle = "#fff";
      g.beginPath();
      g.moveTo(xx - 13, by + 8);
      g.lineTo(xx + 13, by + 8);
      g.lineTo(xx, by - 14);
      g.fill();
      const mile = (v: number) => (v / 1.60934).toFixed(0);
      const when = clock(f.t0 + ((f.t1 - f.t0) * s) / f.km);
      const lv = Math.round(along(f.e, flight.s, s));
      const ty = by + 52;
      say(p, when, M, ty, { size: 44 });
      tagline(
        p,
        `Mile ${mile(s)} of ${f.mi < 20 ? f.mi : Math.round(f.mi)}`,
        W / 2,
        ty - 6,
        { align: "center", size: 24, color: p.ink },
      );
      const word = f.surveyed ? `EF${lv} here` : "";
      if (word)
        say(p, word, W - M, ty, {
          size: 44,
          align: "right",
          color: mixHex(ef[lv], "#ffffff", 0.3),
        });
      // What the teams wrote down, as the tornado reaches it.
      const note = [...f.notes]
        .reverse()
        .find((n) => n[0] <= s + 0.15 && n[0] >= flight.from);
      if (note) {
        let k0 = 0;
        for (let i = 0; i <= 100; i++)
          if (flight.at(i / 100) <= note[0]) k0 = i / 100;
        const since = t - (OVER * 0.55 + k0 * (FLY + OVER * 0.45));
        const a = out(since, 0, 0.35) * (1 - soft(since, 2.3, 0.4));
        if (a > 0) {
          const [what, how] = plainDamage(note[2], note[3]);
          const bw2 = land ? W * 0.42 : W - M * 2;
          const bh = 118;
          const y = by - 66 - bh;
          g.save();
          g.globalAlpha = on * a;
          g.translate((1 - a) * -40, 0);
          g.beginPath();
          g.roundRect(M, y, bw2, bh, 18);
          g.fillStyle = "rgba(6,11,16,.82)";
          g.fill();
          g.lineWidth = 2.5;
          g.strokeStyle = alpha(ef[note[1]], 0.8);
          g.stroke();
          g.fillStyle = ef[note[1]];
          g.beginPath();
          g.roundRect(M, y, 128, bh, [18, 0, 0, 18]);
          g.fill();
          say(p, `EF${note[1]}`, M + 64, y + bh / 2 + 20, {
            size: 56,
            align: "center",
            color: "#0a0d14",
          });
          tagline(p, `${what} · as surveyed`, M + 154, y + 42, { size: 21 });
          const l = setIn(
            g,
            how,
            face(p, 700),
            { w: bw2 - 154 - 24, h: 58 },
            { max: 46, min: 24, lead: 1.02 },
          );
          l.lines.forEach((q2, i) =>
            say(p, q2, M + 154, y + 54 + (i + 0.78) * l.lead, {
              size: l.size,
              weight: 700,
            }),
          );
          g.restore();
        }
      }
      g.restore();
    }
    // ---- the end: what it did
    const e = t - (OVER + FLY + 0.5);
    if (e > 0) {
      const cells: [string, string][] = [
        [
          `${f.mi < 20 ? f.mi : Math.round(f.mi)}`,
          f.mi === 1 ? "mile on the ground" : "miles on the ground",
        ],
        [String(Math.round((f.t1 - f.t0) / 60)), "minutes"],
        ...(f.dead
          ? ([[String(f.dead), f.dead === 1 ? "life lost" : "lives lost"]] as [
              string,
              string,
            ][])
          : []),
        ...(f.hurt
          ? ([
              [
                `${f.hurt >= 1000 ? f.hurt.toLocaleString("en-US") : f.hurt}`,
                "people hurt",
              ],
            ] as [string, string][])
          : []),
      ];
      const cols = land ? cells.length : 2;
      const gap2 = 18;
      const cw = (W - M * 2 - gap2 * (cols - 1)) / cols;
      const ch = land ? 170 : 178;
      const rows = Math.ceil(cells.length / cols);
      const y0 = H - (story ? 230 : 60) - rows * ch - (rows - 1) * gap2 - 40;
      cells.forEach(([n, l], i) => {
        const a = out(e, i * 0.12, 0.5);
        if (a <= 0) return;
        const lone = i === cells.length - 1 && cells.length % cols === 1;
        const x = M + (i % cols) * (cw + gap2);
        const y = y0 + Math.floor(i / cols) * (ch + gap2) + (1 - a) * 50;
        const w1 = lone ? W - M * 2 : cw;
        g.save();
        g.globalAlpha = a;
        g.beginPath();
        g.roundRect(x, y, w1, ch, 20);
        g.fillStyle = "rgba(6,11,16,.84)";
        g.fill();
        g.lineWidth = 2;
        g.strokeStyle = alpha(gold, 0.5);
        g.stroke();
        const s1 = fit(g, n, face(p), w1 - 56, 112);
        say(p, n, x + 28, y + 100, {
          size: s1,
          color: foil(g, y + 100, s1, GOLD),
        });
        tagline(p, l, x + 28, y + ch - 28, {
          size: fit(
            g,
            l.toUpperCase(),
            face(p, 700, "mono"),
            (w1 - 56) * 0.82,
            24,
          ),
        });
        g.restore();
      });
      tagline(
        p,
        f.surveyed > 20
          ? `${f.surveyed.toLocaleString("en-US")} places rated by NOAA survey teams`
          : "Track surveyed by the National Weather Service",
        M,
        H - (story ? 230 : 60),
        { size: 21, a: out(e, 0.6, 0.5) },
      );
    }
  };

  return (
    <Poster
      ready={!!world}
      draw={draw}
      settle={9}
      words={
        f
          ? {
              kick: `${day} · ${f.state}`,
              title: `${f.name} EF${f.ef} tornado`,
              sub: `${f.wind} mph winds, ${wide}, ${f.mi} miles on the ground from ${clock(f.t0)} to ${clock(f.t1)}.`,
              lines: [
                f.dead ? `${f.dead} lives lost` : "",
                f.hurt ? `${f.hurt} people hurt` : "",
                ...f.notes.map(
                  (n) =>
                    `EF${n[1]}: ${plainDamage(n[2], n[3]).join(", ").toLowerCase()}`,
                ),
              ].filter(Boolean),
            }
          : null
      }
      empty={
        flat || (failed && !data) ? (
          <>
            <b>
              {flat
                ? "This device can’t draw the flight"
                : "The survey isn’t answering"}
            </b>
            <span>
              {flat
                ? "It needs 3D graphics. Try the Server option."
                : "Try again in a minute."}
            </span>
          </>
        ) : undefined
      }
    />
  );
}
