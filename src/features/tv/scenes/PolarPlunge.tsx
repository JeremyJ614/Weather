"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { pick } from "@/lib/colors/pick";
import { PLUNGE_LEVELS, thermalDef } from "@/lib/thermal/style";
import { useColors, useMapScene, useScene } from "../core";
import { drawPlunge, room, seats, type Seat, type Sheet } from "./plunge/draw";
import { coldAir } from "./plunge/cold";
import {
  aim,
  between,
  camera,
  close,
  measure,
  whole,
  type Pose,
  type Size,
} from "./plunge/globe";
import { dayName, rgb, sample, useThermal } from "./thermal";
import { Hud, useClipLoop, type HudCtx } from "./video/clip";
import { smooth } from "./video/wow";
import sc from "./Scenes.module.css";

/**
 * Polar Plunge (W12B, redone in W17): the globe fills the picture, tilted over the Arctic, with
 * the GFS 850 mb cold air spilling south day by day. The air is drawn as a lit mass with a bright
 * freezing line (plunge/cold), streamlines ride it, the polar vortex turns on the ground where the
 * 500 mb heights are lowest, and a dozen cities show their own afternoon highs where they are. One
 * city's week runs along the bottom and is the clip's clock. Nothing sits on the map but what
 * belongs to a place on it. The camera, the air and the words (plunge/draw) are all a function of
 * the clip's clock, so a recording starts at second zero and plays through to the end.
 */
const N = 85;
const S = 12;
/** The west half of the globe (the side in view) in pixels; the other half is drawn at half of it. */
const SIZE = { high: [1440, 1280], mid: [1080, 960], low: [720, 640] } as const;
const my = (lat: number) =>
  Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));

/** Seconds before the first day moves, and the closing words' length. */
const INTRO = 2;
const OUTRO = 3.8;
/** The closing words stay up this long before the clip loops (on the TV). */
const HOLD = 1.2;
export const plungeLength = (days: number, dayMs: number) =>
  INTRO + ((Math.max(2, days) - 1) * dayMs) / 1000 + OUTRO;

type Map2 = {
  setProjection?: (p: unknown) => void;
  jumpTo: (o: object) => void;
  stop: () => void;
  project: (l: [number, number]) => { x: number; y: number };
  getCanvas: () => HTMLCanvasElement;
  getCenter: () => { lng: number; lat: number };
  getZoom: () => number;
  getPitch: () => number;
  getBearing: () => number;
  getStyle?: () =>
    | {
        layers?: {
          id: string;
          type: string;
          layout?: { visibility?: string };
        }[];
      }
    | undefined;
  setLayoutProperty: (id: string, k: string, v: unknown) => void;
};
function setProjection(m: Map2, globe: boolean) {
  try {
    m.setProjection?.({ type: globe ? "globe" : "mercator" });
  } catch {
    try {
      m.setProjection?.(globe ? "globe" : "mercator");
    } catch {
      /* not offered here */
    }
  }
}

/** The corners of the lower 48, which stay in the picture once the camera is down. */
const HOME: [number, number][] = [
  [48.4, -124.7],
  [34.5, -120.6],
  [25.8, -97.2],
  [24.6, -81.2],
  [44.8, -67],
];

export default function PolarPlunge() {
  const ctx = useScene();
  const colors = useColors();
  const data = useThermal();
  const [failed, setFailed] = useState(false);
  const cityName = String(ctx.opt.city ?? "Minneapolis");
  const dayMs = Math.max(600, Number(ctx.opt.speed ?? 1600) || 1600);
  const streams = ctx.opt.streams !== "off";
  const days = data?.plunge.days.length ?? 7;
  const LEN = plungeLength(days, dayMs);

  const ramp = useMemo(
    () =>
      PLUNGE_LEVELS.map((_, i) =>
        rgb(pick(colors, `thermal:cold:${i}`, thermalDef(`thermal:cold:${i}`))),
      ),
    [colors],
  );
  const warm = pick(colors, "thermal:hot:0", thermalDef("thermal:hot:0"));
  const stream = pick(colors, "thermal:stream", thermalDef("thermal:stream"));
  const vortex = pick(colors, "thermal:vortex", thermalDef("thermal:vortex"));

  // Once per run: the coldest air over the lower 48 and where the vortex turns on our side.
  const facts = useMemo(() => {
    if (!data) return null;
    const p = data.plunge;
    let best = Infinity;
    const core = p.days.map((d) => {
      for (let lat = 26; lat <= 49; lat += 1.5)
        for (let lon = -124; lon <= -68; lon += 1.5)
          best = Math.min(best, sample(p, d.t, lat, lon, true));
      // The middle of the lowest heights, so it wanders instead of jumping.
      const low: [number, number, number][] = [];
      for (let lat = 54; lat <= 82; lat += 2)
        for (let lon = -160; lon <= -56; lon += 4)
          low.push([sample(p, d.z, lat, lon, true), lat, lon]);
      const z0 = Math.min(...low.map((q) => q[0]));
      const reach = z0 > 1000 ? 80 : 8;
      let [w, la, lo] = [0, 0, 0];
      for (const [z, lat, lon] of low) {
        const k = Math.max(0, z0 + reach - z) ** 2;
        w += k;
        la += k * lat;
        lo += k * lon;
      }
      return { lat: la / w, lon: lo / w };
    });
    return { t: Math.round(best), core };
  }, [data]);

  const sheet = useMemo<Sheet | null>(() => {
    if (!data || !facts) return null;
    const day = data.plunge.days.map((d) => ({
      name: dayName(d.valid),
      date: new Date(Date.parse(d.valid) - 6 * 3600_000)
        .toLocaleDateString("en-US", {
          month: "short",
          day: "numeric",
          timeZone: "UTC",
        })
        .toUpperCase(),
    }));
    const cities = data.cities.map((c) => {
      const hi = c.days.map((d) => d.hi);
      const low = Math.min(...hi);
      return { ...c, hi, low, lowDay: hi.indexOf(low) };
    });
    return {
      grid: data.plunge,
      days: data.plunge.days,
      day,
      cities,
      city: cities.find((c) => c.name === cityName) ?? cities[0],
      // Each day's hardest fall from the day before it.
      drops: day.map((_, k) => {
        if (!k) return null;
        const c = cities.reduce((a, b) =>
          b.hi[k] - b.hi[k - 1] < a.hi[k] - a.hi[k - 1] ? b : a,
        );
        return { name: c.name, by: Math.round(c.hi[k - 1] - c.hi[k]) };
      }),
      core: facts.core,
      ramp,
      warm: rgb(warm),
      stream,
      vortex,
      run: data.run,
    };
  }, [data, facts, cityName, ramp, warm, stream, vortex]);

  /** Where the clip is: the day as a fraction, and how far the closing words are. */
  const at = (sec: number) => {
    const t = Math.min(LEN, sec % (LEN + HOLD));
    const f = Math.max(0, Math.min(days - 1, (t - INTRO) / (dayMs / 1000)));
    const i = Math.max(0, Math.min(days - 2, Math.floor(f)));
    return {
      t,
      f,
      i,
      j: Math.min(days - 1, i + 1),
      k: Math.min(1, f - i),
      end: Math.max(0, (t - (LEN - OUTRO)) / OUTRO),
    };
  };

  const work = useRef<{
    size: Size;
    paint: (sec: number) => void;
    pole: HTMLCanvasElement;
    poses?: { key: string; from: Pose; to: Pose; on: Pose };
  } | null>(null);

  /** The camera at a second of the clip, for a picture of this size. */
  const pose = (sec: number, w: number, h: number): Pose | null => {
    const o = work.current;
    const m = ctx.map as unknown as Map2 | null;
    if (!o || !m || !w || !h) return null;
    if (ctx.editing) {
      const c = m.getCenter();
      return {
        lat: c.lat,
        lon: c.lng,
        r:
          (o.size.r0 * 2 ** m.getZoom()) /
          Math.cos((c.lat * Math.PI) / 180) ** o.size.grow,
        pitch: m.getPitch(),
        bearing: m.getBearing(),
        x: w / 2,
        y: h / 2,
      };
    }
    const key = `${w}x${h}`;
    if (o.poses?.key !== key) {
      const r = room(w, h);
      const look = { lat: 50, lon: -97, pitch: r.pitch, bearing: 0 };
      const down = close(look, HOME, r.map, h);
      o.poses = {
        key,
        from: whole({ lat: 74, lon: -122, pitch: 0, bearing: -26 }, r.globe, h),
        to: { ...down, lon: -101, bearing: -5, r: down.r * 0.96 },
        on: { ...down, lon: -94, bearing: 5, r: down.r * 1.02 },
      };
    }
    const { from, to, on } = o.poses;
    if (ctx.calm) return between(to, on, 0.5);
    const { t } = at(sec);
    // Down from over the pole, then a slow drift east with the front.
    return between(
      from,
      between(to, on, smooth((t - 1.5) / (LEN - 1.5))),
      smooth((t - 0.35) / (INTRO + 1.5)),
    );
  };

  // The air and the camera, every frame.
  useClipLoop((sec) => {
    const o = work.current;
    const m = ctx.map as unknown as Map2 | null;
    if (!o || !m) return;
    o.paint(sec);
    if (ctx.editing) return;
    const c = m.getCanvas();
    const p = pose(sec, c.clientWidth, c.clientHeight);
    if (p) m.jumpTo(aim(p, o.size, c.clientWidth, c.clientHeight));
  }, !!data);

  useMapScene(
    (kit) => {
      if (!data) return;
      const m = kit.m as unknown as Map2;
      setProjection(m, true);
      m.stop();
      const merc = { top: my(N), bottom: my(S) };
      const air = coldAir(
        data.plunge,
        data.plunge.days.map((d) => d.t),
        ramp,
        ramp[ramp.length - 1],
        merc,
      );
      if (!air) {
        setFailed(true);
        ctx.done();
        return () => setProjection(m, false);
      }
      // The map's own names go (the cities here carry their temperatures), and its coasts and
      // borders stay on top of the air.
      const hidden: string[] = [];
      let over: string | undefined;
      for (const l of m.getStyle?.()?.layers ?? []) {
        if (l.type === "line" && /state|nation|county|coast|border/.test(l.id))
          over ??= l.id;
        if (l.type !== "symbol" || l.layout?.visibility === "none") continue;
        m.setLayoutProperty(l.id, "visibility", "none");
        hidden.push(l.id);
      }
      const [W, H] = SIZE[ctx.tier] ?? SIZE.mid;
      const halves = [-180, 0].map((lon0) => {
        const c = document.createElement("canvas");
        c.width = lon0 ? W : W / 2;
        c.height = lon0 ? H : H / 2;
        const id = `pp-${lon0 ? "w" : "e"}`;
        kit.src(id, {
          type: "canvas",
          canvas: c,
          animate: true,
          coordinates: [
            [lon0, N],
            [lon0 + 180, N],
            [lon0 + 180, S],
            [lon0, S],
          ],
        });
        kit.layer(
          {
            id,
            type: "raster",
            source: id,
            paint: {
              "raster-opacity": 1,
              "raster-fade-duration": 0,
              "raster-resampling": "linear",
            },
          },
          over,
        );
        return { lon0, c, g: c.getContext("2d")! };
      });
      const c = m.getCanvas();
      const pole = document.createElement("canvas");
      pole.width = pole.height = ctx.tier === "low" ? 160 : 288;
      const top = pole.getContext("2d")!;
      work.current = {
        pole,
        size: measure(m, c.clientHeight || 600),
        paint(sec) {
          const { i, j, k } = at(sec);
          for (const { lon0, c: to, g } of halves) {
            const pic = air.paint({
              lon0,
              w: to.width,
              h: to.height,
              i,
              j,
              k,
              pen: (to.width / 1440) * 1.35,
            });
            const [w, h] = [to.width, to.height];
            g.clearRect(0, 0, w, h);
            g.drawImage(pic, 0, 0, w, h, 0, 0, w, h);
          }
          const r = pole.width;
          const pic = air.paint({
            lon0: "pole",
            w: r,
            h: r,
            i,
            j,
            k,
            pen: 1.35,
          });
          top.clearRect(0, 0, r, r);
          top.drawImage(pic, 0, 0, r, r, 0, 0, r, r);
        },
      };
      work.current.paint(0);
      ctx.done();
      return () => {
        work.current = null;
        air.drop();
        for (const id of hidden)
          try {
            m.setLayoutProperty(id, "visibility", "visible");
          } catch {
            /* the style went first */
          }
        setProjection(m, false);
      };
    },
    [data, ramp],
  );

  useEffect(() => {
    if (!data || !facts) return;
    ctx.title({
      kick: "Arctic air",
      title: "Polar|Plunge",
      sub: `Air 5,000 ft up, the next ${days} days · coldest ${facts.t}°C`,
    });
    // ctx.title is stable for this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, facts, days]);
  useEffect(() => {
    if (data === null) ctx.done();
    // ctx.done is stable for this screen
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  const seated = useRef<{ key: string; sheet: Sheet; list: Seat[] } | null>(
    null,
  );
  const draw = (h: HudCtx) => {
    if (!sheet) return;
    const p = pose(h.sec, h.w, h.h);
    if (!p) return;
    const key = `${h.w}x${h.h}:${LEN}:${ctx.calm}`;
    if (
      ctx.editing ||
      seated.current?.key !== key ||
      seated.current.sheet !== sheet
    ) {
      const path = [];
      for (let sec = 0; sec <= LEN; sec += 0.25)
        path.push({ sec, cam: camera(pose(sec, h.w, h.h) ?? p, h.h) });
      seated.current = { key, sheet, list: seats(sheet, path, h.w, h.h) };
    }
    drawPlunge(h, camera(p, h.h), p, sheet, {
      ...at(h.sec),
      sec: h.sec,
      streams,
      tier: ctx.tier,
      seats: seated.current.list,
      pole: work.current?.pole,
    });
  };

  if (data === null || failed)
    return (
      <p className={sc.note}>
        {failed
          ? "This device could not draw the cold air."
          : "The GFS cold air fields are being built. They refresh twice a day."}
      </p>
    );
  return data ? <Hud draw={draw} under /> : null;
}
