"use client";

import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import type { Colors } from "@/lib/colors/pick";
import { loopFiles } from "@/lib/radar/noaa";
import type { MrmsFile } from "@/lib/radar/mrms";
import { inkOf, nearest } from "@/lib/radar/glide";
import { foldedColor, inkRow, siteStops } from "@/lib/radar/site";
import { DAY, HOUR, momentsOf, type PastMap } from "@/lib/radar/past";
import type { Site } from "@/features/replay/radar/level2/sites";
import type { GlideLayer, Raster } from "../glide/GlideLayer";
import type { Glider, Told } from "../glide/Glider";
import { Clock } from "../glide/clock";
import type { SweepLayer } from "../site/SweepLayer";
import type { Turn } from "../site/feed";
import { accent, stepOf } from "../site/useSite";

export type PastMp = {
  getLayer: (id: string) => unknown;
  addLayer: (l: unknown, before?: string) => void;
  removeLayer: (id: string) => void;
  getContainer: () => HTMLElement;
  getCenter: () => { lat: number; lng: number };
  getZoom: () => number;
  flyTo: (o: object) => void;
  project: (p: [number, number]) => { x: number; y: number };
  on: (e: string, f: () => void) => void;
  off: (e: string, f: () => void) => void;
};
/** What lies over the replayed radar, lowest first. */
const OVER = ["past-box", "storm-cone"];
/** Storm minutes a second at 1×; one radar's own scans are 3 MB each, so it goes slower. */
const PACE = 6;
const SITE_PACE = 3;
const NOTHING = { key: "", times: [] as number[], files: [] as MrmsFile[] };
const hold = 14;

/**
 * One storm day on the map, played by the smooth loop's own player (upgrade 7.3): pictures come
 * from the archives a few ahead of the playhead, so any day since 2011 plays as it loads.
 */
export function usePast({
  map,
  ready,
  what,
  paint,
  own,
  day,
  smooth,
  speed,
  playing,
  lent,
  gap,
  clock,
  onEnd,
}: {
  map: RefObject<unknown>;
  ready: boolean;
  what: PastMap;
  /** The NOAA map's colors. */
  paint: string[];
  own?: Colors;
  day: number;
  smooth: boolean;
  speed: number;
  playing: boolean;
  /** A share has the map. */
  lent: boolean;
  /** Least milliseconds between two frames; 0 steps from scan to scan. */
  gap: number;
  clock: Clock;
  onEnd: () => void;
}) {
  const [told, setTold] = useState<Told | null>(null);
  const [list, setList] = useState(NOTHING);
  const [bad, setBad] = useState("");
  const [still, setStill] = useState(0);
  const [site, setSite] = useState<Site | null>(null);
  const [motion, setMotion] = useState<[number, number]>([0, 0]);
  const player = useRef<Glider<never> | null>(null);
  const sweep = useRef<SweepLayer | null>(null);
  const turns = useRef(new Map<string, Turn>());
  const { kind } = what;
  const look = what.site;
  const colorsKey = paint.join();
  const done = useRef(onEnd);
  useEffect(() => {
    done.current = onEnd;
  });

  // One radar: the nearest to the middle of the map, and another when the map has moved on.
  useEffect(() => {
    const mp = map.current as PastMp | null;
    if (kind !== "site" || !ready || !mp) return;
    let live = true;
    let at: Site | null = null;
    const choose = async () => {
      const { nearestSites, kmBetween } =
        await import("@/features/replay/radar/level2/sites");
      const c = mp.getCenter();
      const [near] = nearestSites(c.lat, c.lng, 1);
      if (!live || !near || near.id === at?.id) return;
      if (at && kmBetween(c.lat, c.lng, at.lat, at.lon) < near.km * 1.35)
        return;
      at = near;
      setSite(near);
    };
    void choose();
    mp.on("moveend", choose);
    return () => {
      live = false;
      mp.off("moveend", choose);
    };
  }, [map, ready, kind]);

  const wear = useMemo(
    () =>
      look && {
        m: look,
        ink: inkRow(look, siteStops(look, own)),
        folded: foldedColor(own),
        smooth: true,
        solid: 1,
        motion,
      },
    [look, own, motion],
  );
  const now = useRef({ colorsKey, wear, smooth });
  useEffect(() => {
    now.current = { colorsKey, wear, smooth };
  });

  // The painter and the player for this kind of map.
  const [made, setMade] = useState("");
  const siteId = site?.id ?? "";
  const key =
    kind === "site" ? (siteId ? `site|${siteId}` : "") : `sky|${colorsKey}`;
  useEffect(() => {
    const mp = map.current as PastMp | null;
    if (!ready || !mp || !key) return;
    let live = true;
    let layer: GlideLayer | SweepLayer | null = null;
    let p: Glider<never> | null = null;
    (async () => {
      const [{ Glider: G }, r, layers] = await Promise.all([
        import("../glide/Glider"),
        import("../glide/reels"),
        kind === "site"
          ? import("../site/SweepLayer")
          : import("../glide/GlideLayer"),
      ]);
      if (!live) return;
      if ("SweepLayer" in layers) {
        const l = new layers.SweepLayer(
          { ...now.current.wear!, light: accent() },
          stepOf(),
        );
        l.setRadar(site!);
        sweep.current = l;
        layer = l;
      } else {
        const l = new layers.GlideLayer();
        const c = now.current.colorsKey;
        l.ink = c ? inkOf(c.split(",")) : r.mosaicInk(true);
        layer = l;
      }
      mp.addLayer(
        layer,
        OVER.find((x) => mp.getLayer(x)),
      );
      p = new G<never>(mp as never, layer as never, {
        gap: gap || 100,
        smooth: now.current.smooth && gap > 0,
        ahead: kind === "site" ? 2 : 5,
        tick: (t) => clock.set(t),
        tell: (s) => {
          if (!live) return;
          setTold(s);
          if (s.ended) done.current();
        },
      });
      player.current = p;
      setMade(key);
    })();
    return () => {
      live = false;
      player.current = sweep.current = null;
      setMade("");
      setTold(null);
      p?.close();
      try {
        if (layer && mp.getLayer(layer.id)) mp.removeLayer(layer.id);
      } catch {
        /* the map is already gone */
      }
    };
    // The radar's own name stands for it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, ready, key, kind, gap, clock]);

  useEffect(() => {
    if (wear && made) sweep.current?.setWear({ ...wear, light: accent() });
  }, [wear, made]);

  // The day's pictures. Twice the speed asks for every other one.
  const step = speed > 1 ? 10 : 5;
  const noaa = what.noaa;
  const reelKey = `${key}|${kind === "noaa" ? noaa?.dir : kind === "site" ? "" : step}|${day}`;
  useEffect(() => {
    if (!made || made !== key) return;
    let live = true;
    (async () => {
      const r = await import("../glide/reels");
      let reel;
      let files: MrmsFile[] = [];
      if (kind === "noaa" && noaa) {
        const { mrmsFiles } = await import("@/lib/radar/mrms");
        files = loopFiles(
          await mrmsFiles(noaa.dir, day, Math.min(day + DAY, Date.now())),
          noaa.every ?? 10,
          DAY / 60_000,
        );
        reel = r.noaaReel(noaa, files);
      } else if (kind === "site") {
        const [{ volumesAround }, { readLowestScan }] = await Promise.all([
          import("@/features/replay/radar/level2/volumes"),
          import("@/features/replay/radar/level2/scan"),
        ]);
        const lists = await Promise.all(
          [day + 6 * HOUR, day + 18 * HOUR].map((t) =>
            volumesAround(siteId, t / 1000),
          ),
        );
        const vols = [
          ...new Map(lists.flat().map((v) => [v.key, v])).values(),
        ].filter((v) => v.time * 1000 >= day && v.time * 1000 < day + DAY);
        const at = vols.map((v) => (v.time + 30) * 1000);
        reel = r.turnReel(key, at, async (i) => {
          const v = vols[i];
          const kept = turns.current;
          const had = kept.get(v.key);
          if (had) return had;
          const scan = await readLowestScan(v);
          const turn = {
            id: v.key,
            at: at[i],
            angle: 0.5,
            sweeps: scan.sweeps,
          };
          kept.set(v.key, turn);
          if (kept.size > hold) kept.delete(kept.keys().next().value!);
          return turn;
        });
      } else reel = r.mosaicReel(momentsOf(day, Date.now(), step));
      const p = player.current;
      if (!live || !p) return;
      if (reel.times.length < 2) return setBad(reelKey);
      setList({ key: reelKey, times: reel.times, files });
      p.open({ ...reel, key: reelKey } as never, clock.t);
    })().catch(() => live && setBad(reelKey));
    return () => {
      live = false;
    };
    // `reelKey` stands for the map, the radar and the day.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [made, reelKey, clock]);
  const open = list.key === reelKey;

  // Spin has the storms' own motion taken out: read once for the day's part that is on screen.
  const half = open && still ? Math.round(still / (3 * HOUR)) : 0;
  useEffect(() => {
    if (!look?.relative || !site || !half) return;
    let live = true;
    import("../site/storms")
      .then((x) => x.motionNear(site, half * 3 * HOUR))
      .then((v) => live && v && setMotion(v))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [look, site, half]);

  const rate = (kind === "site" ? SITE_PACE : PACE) * speed;
  useEffect(() => {
    const p = player.current;
    if (!p || !open) return;
    if (playing) return p.play(rate);
    const t = p.pause();
    if (!t) return;
    clock.set(t, true);
    const later = setTimeout(() => setStill(t), 0);
    return () => clearTimeout(later);
  }, [open, playing, rate, clock, made]);
  useEffect(() => {
    if (made) player.current?.set({ smooth: smooth && gap > 0 });
  }, [made, smooth, gap]);
  useEffect(() => {
    if (made) player.current?.lend(lent);
  }, [made, lent]);
  useEffect(() => {
    const box = (map.current as PastMp | null)?.getContainer();
    if (!made || !box) return;
    let seen = true;
    const tell = () => player.current?.sleep(!seen || document.hidden);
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

  return {
    told: open ? told : null,
    /** The day's list is here. */
    open,
    /** There is nothing of this map on this day. */
    none: bad === reelKey,
    times: open ? list.times : NOTHING.times,
    files: open ? list.files : NOTHING.files,
    /** The real scan it rests on. */
    still: open && !playing ? still : 0,
    site: kind === "site" ? site : null,
    motion,
    /** One radar's scans that are here, oldest first. */
    turns: () => [...turns.current.values()].sort((a, b) => a.at - b.at),
    hold: (t: Turn | null) => sweep.current?.hold(t),
    /** What is on the map this moment (see `Glider.look`). */
    eye: () => (player.current as Glider<Raster> | null)?.look() ?? null,
    /** Under a finger: whatever is nearest. */
    drag: (t: number) => {
      clock.set(t);
      player.current?.seek(t);
    },
    /** Let go: onto the real scan nearest to it. */
    drop: (t: number) => {
      const at =
        open && list.times.length ? list.times[nearest(list.times, t)] : t;
      clock.set(at, true);
      player.current?.seek(at);
      setStill(at);
    },
  };
}
export type Past = ReturnType<typeof usePast>;
