"use client";

import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { loopFiles, type NoaaMap } from "@/lib/radar/noaa";
import type { MrmsFile } from "@/lib/radar/mrms";
import { every, five, inkOf, nearest } from "@/lib/radar/glide";
import { pictureTime, tileUrl, type Product } from "@/lib/radar/products";
import type { Turn } from "../site/feed";
import type { SweepLayer } from "../site/SweepLayer";
import { OVER_RADAR } from "../useNoaa";
import type { GlideLayer, Raster } from "./GlideLayer";
import type { Glider, Told } from "./Glider";
import { Clock } from "./clock";

type Mp = {
  getLayer: (id: string) => unknown;
  addLayer: (l: unknown, before?: string) => void;
  removeLayer: (id: string) => void;
  getContainer: () => HTMLElement;
};
/** Storm minutes a second: an hour goes by in about 7 seconds, two in 12. */
const pace = (span: number) => (span > 60 ? 10 : 8.5);

/** Whether this phone glides, and how often it draws: a weak one steps from scan to scan. */
export function glideGap() {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return 0;
  const tier = document.documentElement.dataset.tier;
  return tier === "low" ? 0 : tier === "high" ? 16 : 33;
}

/**
 * The live map's smooth loop (upgrade 7.3): the last hour or two of whatever is on the radar
 * page, with storms gliding between the real scans. While its first round loads the page keeps
 * stepping through its own frames; `up` says when this one has taken over.
 */
export function useLiveGlide({
  map,
  ready,
  on,
  lent,
  prod,
  noaa,
  colors,
  frames,
  site,
  span,
  smooth,
  speed,
  playing,
  tick,
}: {
  map: RefObject<unknown>;
  ready: boolean;
  /** Admin → Designs has it on, and the time machine doesn't have the map. */
  on: boolean;
  /** A share is filming the map. */
  lent: boolean;
  prod: Product;
  noaa: NoaaMap | null;
  /** The NOAA map's colors. */
  colors: string[];
  /** RealEarth's published frame times. */
  frames: string[];
  /** One radar's loop, once every turn of it is here. */
  site: { key: string; turns: Turn[]; layer: SweepLayer } | null;
  /** Minutes. */
  span: number;
  /** Glide between the scans, or step from one to the next. */
  smooth: boolean;
  /** Times the usual speed. */
  speed: number;
  playing: boolean;
  /** Changes when it's time to look for newer pictures. */
  tick: number;
}) {
  const [gap, setGap] = useState(0);
  const [told, setTold] = useState<Told | null>(null);
  const [up, setUp] = useState("");
  const [bad, setBad] = useState("");
  const [list, setList] = useState<{ times: number[]; files: MrmsFile[] }>(
    NOTHING,
  );
  /** The real scan it is resting on. */
  const [still, setStill] = useState(0);
  const clock = useMemo(() => new Clock(), []);
  const g = useRef<Glider<never> | null>(null);
  useEffect(() => {
    const t = setTimeout(async () => {
      const { canGlide } = await import("./helper");
      if (canGlide()) setGap(glideGap());
    }, 0);
    return () => clearTimeout(t);
  }, []);

  const own = prod.source === "site";
  const layer = site?.layer ?? null;
  const loops =
    prod.source === "iem" ||
    (prod.source === "realearth" && frames.length > 1) ||
    !!noaa?.every ||
    !!layer;
  const paint = colors.join();
  // What is playing; a newer picture of the same thing joins the loop already here.
  const name = own ? `site-${site?.key}` : `${prod.id}|${span}`;
  const can = on && gap > 0 && bad !== name;
  const able = can && ready && loops;
  const key = able ? name : "";
  const now = useRef({ prod, noaa, frames, site, paint, span, smooth });
  useEffect(() => {
    now.current = { prod, noaa, frames, site, paint, span, smooth };
  });

  // The player, made with the first press of Play.
  const [made, setMade] = useState<{ key: string } | null>(null);
  const wants = able && (playing || made?.key === key);
  useEffect(() => {
    const mp = map.current as Mp | null;
    if (!wants || !mp || !key) return;
    let live = true;
    let raster: GlideLayer | null = null;
    let player: Glider<never> | null = null;
    Promise.all([
      import("./Glider"),
      import("./GlideLayer"),
      import("./reels"),
    ]).then(([a, b, r]) => {
      if (!live) return;
      const { site: one, noaa: n, paint: p } = now.current;
      if (!one) {
        raster = new b.GlideLayer();
        raster.ink = n ? inkOf(p.split(",")) : r.mosaicInk();
        mp.addLayer(
          raster,
          OVER_RADAR.find((x) => mp.getLayer(x)),
        );
      }
      player = new a.Glider<never>(
        mp as never,
        (one?.layer ?? raster) as never,
        {
          gap,
          smooth: now.current.smooth,
          tick: (t) => clock.set(t),
          tell: (s) => {
            if (!live) return;
            setTold(s);
            if (s.tired) setGap(0);
            // Its pictures aren't answering: the page steps through its own.
            if (s.failed) setBad(key);
            if (s.up) setUp(key);
          },
        },
      );
      g.current = player;
      setMade({ key });
    });
    return () => {
      live = false;
      g.current = null;
      setMade(null);
      setUp("");
      setTold(null);
      player?.close();
      try {
        if (raster && mp.getLayer(raster.id)) mp.removeLayer(raster.id);
      } catch {
        /* the map is already gone */
      }
    };
  }, [map, wants, key, gap, clock]);

  // Its pictures: a newer list every few minutes, or when one radar's own turns arrive.
  const fresh = own ? (site?.turns.map((t) => t.at).join() ?? "") : `${tick}`;
  useEffect(() => {
    const p = g.current;
    if (!made || made.key !== key || !p) return;
    let live = true;
    (async () => {
      const r = await import("./reels");
      const { prod: q, noaa: n, frames: f, site: one, span: m } = now.current;
      const step = m > 60 ? 10 : 5;
      const files = n
        ? loopFiles(
            await import("@/lib/radar/mrms").then((x) =>
              x.mrmsFiles(n.dir, Date.now() - (m + 20) * 60_000),
            ),
            m > 60 ? Math.max(10, n.every ?? 10) : (n.every ?? 6),
            m,
          )
        : [];
      const reel = one
        ? r.turnReel(
            key,
            one.turns.map((t) => t.at),
            (i) => one.turns[i],
          )
        : n
          ? r.noaaReel(n, files)
          : q.source === "iem"
            ? // The archive has a picture about four minutes after its time.
              r.mosaicReel(every(five(Date.now() - 270_000), m, step))
            : r.pictureReel(
                key,
                f.map(pictureTime),
                (i, z, x, y) =>
                  tileUrl(q, 0, f[i])
                    .replace("{z}", String(z))
                    .replace("{x}", String(x))
                    .replace("{y}", String(y)),
                q.group === "Satellite",
              );
      if (!live || g.current !== p || reel.times.length < 2) return;
      setList({ times: reel.times, files });
      p.open({ ...reel, key } as never);
      clock.set(p.t, true);
    })().catch(() => live && setBad(key));
    return () => {
      live = false;
    };
  }, [made, key, fresh, clock]);

  const rate = (own ? 5 : pace(span)) * speed;
  useEffect(() => {
    const p = g.current;
    if (!p || !made) return;
    if (playing) return p.play(rate);
    const t = p.pause();
    clock.set(t, true);
    const later = setTimeout(() => setStill(t), 0);
    return () => clearTimeout(later);
  }, [made, playing, rate, clock]);
  useEffect(() => {
    if (made) g.current?.set({ smooth });
  }, [made, smooth]);
  useEffect(() => {
    if (made) g.current?.lend(lent);
  }, [made, lent]);

  // Out of sight, it neither draws nor loads.
  useEffect(() => {
    const box = (map.current as Mp | null)?.getContainer();
    if (!made || !box) return;
    let seen = true;
    const tell = () => g.current?.sleep(!seen || document.hidden);
    const eye = new IntersectionObserver(([e]) => {
      seen = e.isIntersecting;
      tell();
    });
    eye.observe(box);
    document.addEventListener("visibilitychange", tell);
    return () => {
      eye.disconnect();
      document.removeEventListener("visibilitychange", tell);
    };
  }, [made, map]);

  const mine = !!up && up === key;
  return {
    /** The smooth loop is what the map shows. */
    up: mine,
    /** This phone can, and the owner has it on. */
    can,
    /** And this map has something to play. */
    able,
    told,
    times: made ? list.times : NOTHING.times,
    files: list.files,
    /** The real scan on the map while it rests. */
    still: mine && !playing ? still : 0,
    clock,
    /** What is on the map this moment (see `Glider.look`). */
    eye: () => (g.current as Glider<Raster> | null)?.look() ?? null,
    /** To the real scan nearest a moment. */
    seek: (t: number) => {
      const at = list.times[nearest(list.times, t)] ?? t;
      g.current?.seek(at);
      clock.set(at, true);
      setStill(at);
    },
  };
}
const NOTHING = { times: [] as number[], files: [] as MrmsFile[] };
export type LiveGlide = ReturnType<typeof useLiveGlide>;
