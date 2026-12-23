"use client";

import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import type { FilmEngine, FilmOpts } from "@/features/chasefilm/engine";
import type { Look } from "@/features/chasefilm/hud";
import "@/features/chasefilm/desk";
import { applyPalette, PAL } from "@/features/replay/palette";
import {
  reflectivityStops,
  velocityStops,
} from "@/features/replay/radar/level2/palettes";
import {
  CUE,
  buildFilm,
  filmAt,
  cuesOf,
  type Film,
  type FilmChase,
  type Peaks,
  type RadarMode,
  type ViewId,
} from "@/lib/chasefilm/story";
import { parseAim } from "@/lib/chasefilm/aim";
import { brightVelocity } from "@/lib/chasefilm/glow";
import { chaseRDef } from "@/lib/chasereplay/style";
import { pick } from "@/lib/colors/pick";
import { useFeed, useScene } from "../../core";
import { stamp } from "./clip";
import v from "../ChaseReplay.module.css";

type Opt = Record<string, string | number | boolean>;
const VIEWS = ["director", "behind", "top", "storm", "orbit", "whole"];
const RADARS = ["auto", "ref", "vel", "half", "beat", "off"];
const CLOUDS = ["solid", "glass", "off"];
const NONE: Peaks = {};

/** The film's options as they are in force (`live`: changed from the Social Corner while it plays). */
function read(opt: Opt, open?: number) {
  const secs = Number(opt.len);
  const slow = Number(opt.slow);
  const cues = cuesOf(opt);
  return {
    story: {
      secs: Number.isFinite(secs) ? Math.min(120, Math.max(8, secs)) : 36,
      slow: Number.isFinite(slow) ? Math.min(4, Math.max(0, slow)) : 2,
      part: opt.part === "storm" ? ("storm" as const) : ("all" as const),
      open,
      beats:
        opt.radar === "beat" ||
        cues.some((c) => CUE.radar[c.key as "m"] === "beat"),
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
      cues,
      aim: parseAim(opt.aim),
      cloud: (CLOUDS.includes(String(opt.cloud)) ? opt.cloud : "solid") as
        "solid" | "glass" | "off",
    } satisfies FilmOpts & { cloud: string },
  };
}

type Make = (o: ConstructorParameters<typeof FilmEngine>[0]) => FilmEngine;

/**
 * A chase from the owner's Chase Log as a film: the page, the data and the Social Corner's
 * controls. The engine draws it (W15's road film, W16's storms in 3D).
 */
export function ChaseFilm({
  make,
  open,
}: {
  make: Make;
  /** Longest the opening runs, seconds. */
  open?: number;
}) {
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
  const now = useMemo(() => read(opt, open), [opt, open]);
  const { secs, slow, part, beats } = now.story;
  // Both are asked for again every few minutes: the same answer must never start the film over.
  const told = useMemo(() => JSON.stringify(data?.chase ?? null), [data]);
  const chase = useMemo(() => JSON.parse(told) as FilmChase | null, [told]);
  const tint = useMemo(() => JSON.stringify(colors ?? {}), [colors]);
  // The day slows down where the radar measured a tornado at its strongest. That is known once this
  // film's scans are in: it is built again on it then, before it plays.
  const T0 = chase?.T0;
  const [peak, setPeak] = useState<{ T0?: number; at: Peaks }>({ at: NONE });
  const peaks = beats && peak.T0 === T0 ? peak.at : NONE;
  const film = useMemo<Film | null>(
    () =>
      chase ? buildFilm(chase, { secs, slow, part, open, beats, peaks }) : null,
    [chase, secs, slow, part, open, beats, peaks],
  );
  const look = useMemo<Look>(() => {
    const c = JSON.parse(tint) as Record<string, string>;
    applyPalette(c);
    return {
      gold: pick(c, "tv:gold", "#f5c86b"),
      route: pick(c, "chaser:route", chaseRDef("chaser:route")),
      torn: pick(c, "chaser:torn", chaseRDef("chaser:torn")),
      meet: pick(c, "chaser:meet", chaseRDef("chaser:meet")),
      ef: { ...PAL.ef },
      ref: reflectivityStops(),
      vel: brightVelocity(velocityStops()),
    };
  }, [tint]);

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
      loading: s.loading,
      loaded: s.all,
      have: s.have,
      want: s.want,
      view: m.view,
      radar: m.mode,
      cam: e.bare(),
      drive: [f.lead + 1.1, f.secs - f.tail] as [number, number],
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
  const peaked = useEffectEvent((f: Film, at: Peaks) => {
    if (f === film) setPeak({ T0, at: { ...peaks, ...at } });
  });
  const start = useEffectEvent(() => {
    const e = make({
      map: ctx.map!,
      provider: ctx.provider ?? "maplibre",
      canvas: canvas.current!,
      tier: ctx.tier,
      look,
      opts: now.film,
      // The film has its own loading screen: the page is up as soon as that is.
      onState: () => mark(),
      onPeaks: (f, at) => peaked(f, at),
    });
    e.setFilm(film!);
    engine.current = e;
    window.__sswxStory = {
      state: () => state(),
      play: () => e.play(),
      pause: () => e.pause(),
      seek: (p) => e.seek(p),
      left: () => e.left(),
      set: (o) =>
        setLive((was) =>
          Object.entries(o).every(([k, x]) => was[k] === x)
            ? was
            : { ...was, ...o },
        ),
    };
    window.__sswxHold = async (what) => {
      if (what === "clip" && e.noRadar)
        throw new Error(
          "This device can't draw the radar. Make it on the server instead.",
        );
      const playing = e.state().playing;
      if (what === "still") e.pause();
      e.sharp(true);
      // Never a picture or a file with something missing in it.
      const all = await e.whole(what === "clip" ? 300_000 : 90_000);
      if (!all) {
        e.sharp(false);
        if (what === "still" && playing) e.play();
        throw new Error(
          "The radar and the map are still loading. Try again in a minute.",
        );
      }
      return () => {
        e.sharp(false);
        if (what === "still" && playing) e.play();
      };
    };
    return e;
  });
  useEffect(() => {
    if (!ok || !canvas.current) return;
    const e = start();
    return () => {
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
      for (let i = 0; !stop.signal.aborted; i++)
        try {
          const got = await fetchWarnings(
            { west: w - 1.2, south: s - 1, east: e + 1.2, north: n + 1 },
            new Date((chase.T0 + t[0][0] - 1800) * 1000),
            new Date((chase.T0 + t[t.length - 1][0] + 600) * 1000),
            chase.T0,
            fetch,
            stop.signal,
          );
          engine.current?.setWarnings(got);
          return;
        } catch {
          // Their archive is often busy: asked twice more, then the film goes without them.
          if (i >= 2) break;
          await new Promise((ok) => setTimeout(ok, 2_500));
        }
      if (!stop.signal.aborted) engine.current?.setWarnings([]);
    })();
    return () => stop.abort();
  }, [ok, chase, wantWarn, look]);

  // Nothing to play: say so (and let the page show it).
  const why =
    failed && !data
      ? "The Chase Log couldn't be read just now. Try again in a minute."
      : !data || (chase && film)
        ? ""
        : day
          ? "There is no chase with a drive on this day in the Chase Log."
          : "The Chase Log has no chase with a drive yet.";
  useEffect(() => {
    if (!why) return;
    mark();
    // A file of that one sentence is no use to anyone: whoever asked for it is told why instead.
    const refuse = async () => {
      throw new Error(why);
    };
    window.__sswxHold = refuse;
    return () => {
      if (window.__sswxHold === refuse) delete window.__sswxHold;
    };
  }, [why]);

  return (
    <>
      <canvas ref={canvas} data-live aria-hidden className={v.film} />
      {why && <p className={v.none}>{why}</p>}
    </>
  );
}
