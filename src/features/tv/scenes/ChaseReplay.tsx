"use client";

import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { FilmEngine, type FilmOpts } from "@/features/chasefilm/engine";
import type { Look } from "@/features/chasefilm/hud";
import "@/features/chasefilm/desk";
import { applyPalette, PAL } from "@/features/replay/palette";
import {
  reflectivityStops,
  velocityStops,
} from "@/features/replay/radar/level2/palettes";
import {
  buildFilm,
  filmAt,
  cuesOf,
  type Film,
  type FilmChase,
  type RadarMode,
  type ViewId,
} from "@/lib/chasefilm/story";
import { chaseRDef } from "@/lib/chasereplay/style";
import { pick } from "@/lib/colors/pick";
import { useFeed, useScene } from "../core";
import { stamp } from "./video/clip";
import v from "./ChaseReplay.module.css";

type Opt = Record<string, string | number | boolean>;
const VIEWS = ["director", "behind", "top", "storm", "orbit", "whole"];
const RADARS = ["auto", "ref", "vel", "half", "off"];

/** The film's options as they are in force (`live`: changed from the Social Corner while it plays). */
function read(opt: Opt) {
  const secs = Number(opt.len);
  const slow = Number(opt.slow);
  return {
    story: {
      secs: Number.isFinite(secs) ? Math.min(120, Math.max(8, secs)) : 36,
      slow: Number.isFinite(slow) ? Math.min(4, Math.max(0, slow)) : 2,
      part: opt.part === "storm" ? ("storm" as const) : ("all" as const),
    },
    film: {
      view: (VIEWS.includes(String(opt.view))
        ? opt.view
        : "director") as ViewId,
      radar: (RADARS.includes(String(opt.radar))
        ? opt.radar
        : "auto") as RadarMode,
      scope: opt.scope !== "off",
      warn: opt.warn !== "off",
      info: (["light", "none"].includes(String(opt.info))
        ? opt.info
        : "full") as FilmOpts["info"],
      cues: cuesOf(opt),
    } satisfies FilmOpts,
  };
}

/**
 * Storm Chase Replay (W15): a chase from the owner's Chase Log as a film. The radar's own scans
 * (reflectivity and storm-relative velocity) are read from NOAA's archive before it plays and
 * move with the clock, the camera leads the car, and the tornadoes stand up where they were.
 */
export default function ChaseReplay() {
  const ctx = useScene();
  const canvas = useRef<HTMLCanvasElement>(null);
  const engine = useRef<FilmEngine | null>(null);
  const day = /^\d{4}-\d\d-\d\d$/.test(String(ctx.opt.day ?? ""))
    ? String(ctx.opt.day)
    : "";
  const { data, failed } = useFeed<{ chase: FilmChase | null }>(
    `/api/tv/chase-replay${day ? `?day=${day}` : ""}`,
    900_000,
  );
  const colors = useFeed<Record<string, string>>(
    "/api/tv/colors",
    600_000,
  ).data;
  const [live, setLive] = useState<Record<string, string>>({});
  const opt = useMemo(() => ({ ...ctx.opt, ...live }), [ctx.opt, live]);
  const now = useMemo(() => read(opt), [opt]);
  const { secs, slow, part } = now.story;
  const chase = data?.chase ?? null;
  const film = useMemo<Film | null>(
    () => (chase ? buildFilm(chase, { secs, slow, part }) : null),
    [chase, secs, slow, part],
  );
  const look = useMemo<Look>(() => {
    const c = colors ?? {};
    applyPalette(c);
    return {
      gold: pick(c, "tv:gold", "#f5c86b"),
      route: pick(c, "chaser:route", chaseRDef("chaser:route")),
      torn: pick(c, "chaser:torn", chaseRDef("chaser:torn")),
      meet: pick(c, "chaser:meet", chaseRDef("chaser:meet")),
      ef: { ...PAL.ef },
      ref: reflectivityStops(),
      vel: velocityStops(),
    };
  }, [colors]);

  const drawn = useRef(false);
  const mark = useEffectEvent(() => {
    if (drawn.current) return;
    drawn.current = true;
    ctx.done();
  });
  const state = useEffectEvent(() => {
    const e = engine.current;
    if (!e?.film) return null;
    const f = e.film;
    const m = e.now;
    if (!m) return null;
    const s = e.state();
    return {
      sec: m.sec,
      secs: f.secs,
      playing: s.playing,
      loaded: s.p,
      have: s.have,
      want: s.want,
      view: m.view,
      radar: m.mode,
      marks: f.torn
        .map((w, i) => ({
          w,
          a: f.approaches.find((x) => x.tornadoIndex === i)?.metres ?? 1e9,
        }))
        .filter(
          ({ w, a }) => w.start >= f.from && w.start <= f.to && a < 160_000,
        )
        .map(({ w }) => ({
          p: filmAt(f, w.start) / f.secs,
          ef: w.ef,
          name: w.name,
          color: look.ef[w.ef] ?? "#ffffff",
        })),
      clock: stamp((f.chase.T0 + m.t) * 1000, f.chase.tz).time,
    };
  });

  /* The engine lives as long as the map and the colors do. */
  const ok = ctx.ready && !!ctx.map && !!film && (colors !== null || failed);
  const start = useEffectEvent(() => {
    const e = new FilmEngine({
      map: ctx.map!,
      provider: ctx.provider ?? "maplibre",
      canvas: canvas.current!,
      tier: ctx.tier,
      look,
      opts: now.film,
      onState: (s) => {
        // The page counts as drawn once enough of the radar is in to play.
        if (s.full || s.p >= 0.34) mark();
      },
    });
    e.setFilm(film!);
    engine.current = e;
    window.__sswxStory = {
      state: () => state(),
      play: () => e.play(),
      pause: () => e.pause(),
      seek: (p) => e.seek(p),
      set: (o) =>
        setLive((was) =>
          Object.entries(o).every(([k, x]) => was[k] === x)
            ? was
            : { ...was, ...o },
        ),
    };
    window.__sswxHold = async (what) => {
      const playing = e.state().playing;
      if (what === "still") e.pause();
      await e.whole(what === "clip" ? 90_000 : 15_000);
      return () => {
        if (what === "still" && playing) e.play();
      };
    };
    return e;
  });
  useEffect(() => {
    if (!ok || !canvas.current) return;
    const e = start();
    // A slow or missing archive never holds the page back for good: the film plays without it.
    const t = setTimeout(mark, 38_000);
    return () => {
      clearTimeout(t);
      e.destroy();
      engine.current = null;
      delete window.__sswxStory;
      delete window.__sswxHold;
    };
  }, [ok, ctx.map, look]);
  useEffect(() => {
    if (film && engine.current && engine.current.film !== film)
      engine.current.setFilm(film);
  }, [film]);
  useEffect(() => {
    engine.current?.setOpts(now.film);
  }, [now.film]);

  /* The day's tornado and severe warnings, from the Iowa Environmental Mesonet's archive. */
  const wantWarn = now.film.warn;
  useEffect(() => {
    if (!ok || !chase || !wantWarn) return;
    const stop = new AbortController();
    void (async () => {
      const { fetchWarnings } =
        await import("@/features/replay/import/sources");
      const t = chase.track;
      let [w, s, e, n] = [180, 90, -180, -90];
      for (const q of t) {
        w = Math.min(w, q[2]);
        e = Math.max(e, q[2]);
        s = Math.min(s, q[1]);
        n = Math.max(n, q[1]);
      }
      const got = await fetchWarnings(
        { west: w - 1.2, south: s - 1, east: e + 1.2, north: n + 1 },
        new Date((chase.T0 + t[0][0] - 1800) * 1000),
        new Date((chase.T0 + t[t.length - 1][0] + 600) * 1000),
        chase.T0,
        fetch,
        stop.signal,
      );
      engine.current?.setWarnings(got);
    })().catch(() => {
      /* the film plays without them */
    });
    return () => stop.abort();
  }, [ok, chase, wantWarn, look]);

  // Nothing to play: say so (and let the page show it).
  const empty = !!data && (!chase || !film);
  const bad = failed && !data;
  useEffect(() => {
    if (empty || bad) mark();
  }, [empty, bad]);

  return (
    <>
      <canvas ref={canvas} data-live aria-hidden className={v.film} />
      {(empty || bad) && (
        <p className={v.none}>
          {bad
            ? "The Chase Log couldn't be read just now. Try again in a minute."
            : day
              ? "There is no chase with a drive on this day in the Chase Log."
              : "The Chase Log has no chase with a drive yet."}
        </p>
      )}
    </>
  );
}
