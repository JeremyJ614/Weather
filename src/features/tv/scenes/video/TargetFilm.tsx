"use client";

import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import "@/features/chasefilm/desk";
import type { StoryState } from "@/features/chasefilm/desk";
import { applyPalette } from "@/features/replay/palette";
import { reflectivityStops } from "@/features/replay/radar/level2/palettes";
import type { DataOpts } from "@/features/targetfilm/DataFilm";
import type { TLook } from "@/features/targetfilm/ink";
import type { MapOpts } from "@/features/targetfilm/MapFilm";
import type { PlayState } from "@/features/targetfilm/Player";
import type { VerifyDay } from "@/lib/chase/verify";
import { parseAim } from "@/lib/chasefilm/aim";
import { pick } from "@/lib/colors/pick";
import { buildFilm, timeAt, type TFilm } from "@/lib/targetfilm/story";
import { tvc } from "@/lib/tv/colors";
import { useFeed, useScene, type Tier, type TvMap } from "../../core";
import v from "../ChaseReplay.module.css";

/** Everything either film can be told; each takes what it knows. */
export type FilmOpts = MapOpts & DataOpts;
/** What the page asks of a film, whichever way it draws the day. */
export type TargetEngine = {
  film: TFilm | null;
  /** Why the radar can't be drawn on this device, if it can't. */
  noRadar?: string | null;
  /** The day's radar: pictures in, pictures wanted, and whether the archive let it down. */
  radarIs?: () => {
    have: number;
    want: number;
    short: "some" | "all" | null;
    slow: boolean;
  };
  setFilm: (f: TFilm) => void;
  setOpts: (o: FilmOpts) => void;
  state: () => PlayState;
  play: () => void;
  pause: () => void;
  seek: (p: number) => void;
  left: () => number;
  whole: (ms: number) => Promise<boolean>;
  sharp: (on: boolean) => void;
  bare?: () => StoryState["cam"];
  destroy: () => void;
};
export type TargetMake = (o: {
  map: TvMap | null;
  canvas: HTMLCanvasElement;
  tier: Tier;
  look: TLook;
  opts: FilmOpts;
  onState: () => void;
}) => TargetEngine;

type Opt = Record<string, string | number | boolean>;
const VIEWS = ["director", "top", "orbit", "whole"];

/** The film's options as they are in force (some change from the Social Corner while it plays). */
function read(opt: Opt) {
  const secs = Number(opt.len);
  return {
    secs: secs ? Math.min(120, Math.max(8, secs)) : 36,
    film: {
      view: (VIEWS.includes(String(opt.view))
        ? opt.view
        : "director") as MapOpts["view"],
      radar: opt.radar !== "off",
      warn: opt.warn !== "off",
      info: (["light", "none"].includes(String(opt.info))
        ? opt.info
        : "full") as MapOpts["info"],
      aim: parseAim(opt.aim),
      sky: opt.sky === "plain" ? "plain" : "storm",
      why: opt.why !== "off",
      reach: Math.max(0, Number(opt.reach) || 0),
    } satisfies FilmOpts,
  };
}
const clockCT = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Chicago",
  hour: "numeric",
  minute: "2-digit",
});

/**
 * A past day of the Storm Chasing Outlook as a film (ZW5): the page, the day and the Social
 * Corner's controls. Every look the model took and every retarget is in it. The engine draws it
 * on the map or as numbers.
 */
export function TargetFilm({
  make,
  kind,
}: {
  make: TargetMake;
  kind: "map" | "data";
}) {
  const ctx = useScene();
  const canvas = useRef<HTMLCanvasElement>(null);
  const engine = useRef<TargetEngine | null>(null);
  const day = /^\d{4}-\d\d-\d\d$/.test(String(ctx.opt.day ?? ""))
    ? String(ctx.opt.day)
    : "auto";
  const { data, failed } = useFeed<VerifyDay>(
    `/api/tv/chase?day=${day}&v=2`,
    3_600_000,
  );
  const colors = useFeed<Record<string, string>>(
    "/api/tv/colors",
    600_000,
  ).data;
  const [live, setLive] = useState<Record<string, string>>({});
  const opt = useMemo(() => ({ ...ctx.opt, ...live }), [ctx.opt, live]);
  const now = useMemo(() => read(opt), [opt]);
  const { secs } = now;
  // Asked for again now and then: the same answer must never start the film over.
  const told = useMemo(() => JSON.stringify(data ?? null), [data]);
  const tint = useMemo(() => JSON.stringify(colors ?? {}), [colors]);
  const film = useMemo<TFilm | null>(() => {
    const d = JSON.parse(told) as VerifyDay | null;
    return d?.looks ? buildFilm(d, { secs, kind }) : null;
  }, [told, secs, kind]);
  const look = useMemo<TLook>(() => {
    const c = JSON.parse(tint) as Record<string, string>;
    applyPalette(c);
    return {
      gold: pick(c, "tv:gold", "#f5c86b"),
      lane: [tvc(c, "tv:cv:t1"), tvc(c, "tv:cv:t2")],
      kind: {
        t: tvc(c, "tv:cv:tor"),
        w: tvc(c, "tv:cv:wind"),
        h: tvc(c, "tv:cv:hail"),
      },
      warn: {
        TO: tvc(c, "tv:cv:wTO"),
        SV: tvc(c, "tv:cv:wSV"),
        FF: tvc(c, "tv:cv:wFF"),
      },
      hit: tvc(c, "tv:cv:hit"),
      close: tvc(c, "tv:cv:close"),
      miss: tvc(c, "tv:cv:miss"),
      scan: tvc(c, "tv:cv:scan"),
      ref: reflectivityStops(),
      sky: tvc(c, "tv:cv:sky"),
    };
  }, [tint]);

  const drawn = useRef(false);
  const mark = useEffectEvent(() => {
    if (drawn.current) return;
    drawn.current = true;
    ctx.done();
  });
  const state = useEffectEvent((): StoryState | null => {
    const e = engine.current;
    const f = e?.film;
    if (!e || !f) return null;
    const s = e.state();
    const r = e.radarIs?.();
    const first = f.parts.find((p) => p.id === "look");
    const end = f.parts[f.parts.length - 1];
    return {
      sec: Math.min(f.secs, s.sec),
      secs: f.secs,
      playing: s.playing,
      loading: s.loading,
      loaded: s.all,
      have: r?.have ?? 0,
      want: r?.want ?? 0,
      note: e.noRadar
        ? "This device can't draw the radar. Make the video on the server instead."
        : r?.short
          ? `${r.short === "all" ? "The radar archive isn't answering." : "Part of the day's radar didn't come in."} Switch the radar off and on to ask again.`
          : r?.slow
            ? "The radar archive is slow to answer. Still asking."
            : "",
      view: now.film.view,
      radar: kind === "map" && now.film.radar ? "ref" : "off",
      cam: e.bare?.() ?? null,
      drive: [(first?.a ?? 0) + 1.1, end.a],
      // Every look on the rail, and each tornado that landed beside a target.
      marks: [
        ...f.parts.flatMap((p) =>
          p.id === "look"
            ? [
                {
                  p: p.a / f.secs,
                  ef: p.look
                    ? p.steps.some((x) => x.kind === "move")
                      ? "Retargeted at"
                      : "Looked again at"
                    : "First look at",
                  name: clockCT.format(timeAt(f, p.a + 0.05)),
                  color: p.look ? look.scan : look.gold,
                },
              ]
            : [],
        ),
        ...f.reports
          .filter((r) => r.k === "t" && r.near.length)
          .map((r) => ({
            p: r.at / f.secs,
            ef: "Tornado report near",
            name: r.p,
            color: look.kind.t,
          })),
      ],
      clock: clockCT.format(timeAt(f, s.sec)),
    };
  });

  /* The engine lives as long as the map and the colors do. */
  const ok =
    (kind === "data" || (ctx.ready && !!ctx.map)) &&
    !!film &&
    (colors !== null || failed);
  const start = useEffectEvent(() => {
    const e = make({
      map: ctx.map,
      canvas: canvas.current!,
      tier: ctx.tier,
      look,
      opts: now.film,
      // The film has its own loading screen: the page is up as soon as that is.
      onState: () => mark(),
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
      const go = () => {
        e.sharp(false);
        if (what === "still" && playing) e.play();
      };
      const short = what === "clip" && !!e.radarIs?.().short;
      if (all && !short) return go;
      go();
      throw new Error(
        short
          ? "The radar archive isn't answering, so the file would be missing its radar. Try again in a few minutes, or turn the radar off."
          : "The day is still loading. Try again in a minute.",
      );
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

  // Nothing to play: say so (and let the page show it).
  const why =
    film || (!data && !failed)
      ? ""
      : data
        ? "The outlook picked no targets this day. Try another day."
        : "That day of the outlook couldn't be read just now. Try again in a minute.";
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
