"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { loopFiles, type NoaaMap } from "@/lib/radar/noaa";

/** The lower 48 and its edges: all that MRMS covers. */
export const NOAA_BOX = [-130, 20, -60, 55];
/** A box's corners, as a map wants a picture's. */
export const corners = ([w, s, e, n]: number[]) =>
  [
    [w, n],
    [e, n],
    [e, s],
    [w, s],
  ] as [number, number][];

export type NoaaFrame = {
  /** NOAA's file. */
  key: string;
  valid: string;
  /** The picture (a blob: address). */
  url: string;
  top: number | null;
  /** Where the strongest value is, [lat, lon]. */
  at: [number, number] | null;
  /** The value at the viewer's place. */
  here: number | null;
};
type Pic = { updateImage: (o: object) => void };
type M = {
  getSource: (id: string) => unknown;
  addSource: (id: string, src: object) => void;
  removeSource: (id: string) => void;
  getLayer: (id: string) => unknown;
  addLayer: (l: object, before?: string) => void;
  removeLayer: (id: string) => void;
  setPaintProperty: (id: string, k: string, v: unknown) => void;
  getBounds: () => {
    getWest: () => number;
    getSouth: () => number;
    getEast: () => number;
    getNorth: () => number;
  };
  on: (e: "movestart" | "moveend" | "idle", f: () => void) => void;
  off: (e: "movestart" | "moveend" | "idle", f: () => void) => void;
};
/** What lies over the radar's pictures, lowest first: a new picture goes in under it. */
export const OVER_RADAR = ["rotation", "storm-cone"];
export const layerOf = (f: { valid: string }) => `noaa-${f.valid}`;

/** Draws one of NOAA's files over a box, in the map's own colors. */
export async function drawNoaa(
  m: NoaaMap,
  key: string,
  colors: string[],
  box: number[],
  width: number,
  points?: [number, number][],
) {
  const { drawMrms } = await import("@/features/models/frames");
  return drawMrms({
    mrms: key,
    want: m.want,
    times: m.times,
    scale: { levels: m.levels },
    colors,
    box,
    width,
    points,
  });
}

type State = {
  id: string;
  frames: NoaaFrame[];
  /** Pictures still to come of the loop asked for. */
  left: number;
  error: boolean;
};

/**
 * A map drawn on this device from NOAA's own MRMS files (upgrade 6.1): the newest picture first,
 * its last hour only once Play asks for it (each file is about a megabyte), and a sharp redraw
 * of whatever the viewer zooms in on. It owns its layers, `noaa-<time>`; the page steps them.
 */
export function useNoaa({
  map,
  ready,
  m,
  colors,
  hour,
  tick,
  place,
  opacity,
  paused,
  shown,
}: {
  map: RefObject<unknown>;
  ready: boolean;
  /** The map to draw, or none. */
  m: NoaaMap | null;
  colors: string[];
  /** Load the last hour as well. */
  hour: boolean;
  /** Changes when it's time to look for a newer file. */
  tick: number;
  place: { lat: number; lon: number } | null;
  opacity: number;
  /** The loop stands still, so the view can be redrawn sharp. */
  paused: boolean;
  /** The frame on screen: its file's time. */
  shown: string;
}) {
  const [state, setState] = useState<State | null>(null);
  /** Pictures already drawn, so a refresh only draws what's new. */
  const made = useRef(new Map<string, NoaaFrame>());
  const paint = colors.join();
  const spot = place ? `${place.lat},${place.lon}` : "";
  const look = m ? `${m.id}|${paint}|${spot}` : "";

  // Another map, palette or place: the old pictures go once the map has let go of them.
  useEffect(() => {
    const had = made.current;
    return () => {
      const urls = [...had.values()].map((f) => f.url);
      had.clear();
      setTimeout(() => urls.forEach((u) => URL.revokeObjectURL(u)), 15000);
    };
  }, [look]);

  useEffect(() => {
    if (!m) return;
    let on = true;
    const box: [number, number][] | undefined = place
      ? [[place.lat, place.lon]]
      : undefined;
    const put = (frames: NoaaFrame[], left: number) =>
      on && setState({ id: look, frames, left, error: false });
    const one = async (f: { key: string; valid: string }) => {
      const had = made.current.get(f.key);
      if (had) return had;
      const r = await drawNoaa(m, f.key, colors, NOAA_BOX, 2000, box);
      if (!on) return null;
      const out: NoaaFrame = {
        ...f,
        url: URL.createObjectURL(r.png),
        top: r.top,
        at: r.at,
        here: r.values?.[0] ?? null,
      };
      made.current.set(f.key, out);
      return out;
    };
    const run = async () => {
      const { mrmsFiles, newestMrms } = await import("@/lib/radar/mrms");
      if (!hour || !m.every) {
        const f = await newestMrms(m.dir, m.back);
        if (!f) throw new Error("no file");
        const got = await one(f);
        if (got) put([got], 0);
        return;
      }
      const files = loopFiles(
        await mrmsFiles(m.dir, Date.now() - 80 * 60_000),
        m.every,
      );
      if (!files.length) throw new Error("no file");
      // Newest first, so the loop starts short and grows back in time.
      // `false` is a file that wouldn't read: left out of the loop, not waited for.
      const got: (NoaaFrame | false | null)[] = files.map(
        (f) => made.current.get(f.key) ?? null,
      );
      const whole = () => {
        let k = got.length;
        while (k > 0 && got[k - 1] !== null) k--;
        return got.slice(k).filter((f): f is NoaaFrame => !!f);
      };
      const todo = files.map((_, i) => i).filter((i) => !got[i]);
      let left = todo.length;
      if (whole().length) put(whole(), left);
      const lane = async () => {
        for (let i = todo.pop(); i !== undefined && on; i = todo.pop()) {
          got[i] = (await one(files[i]).catch(() => null)) ?? false;
          left--;
          if (whole().length) put(whole(), left);
        }
      };
      await Promise.all([lane(), lane()]);
    };
    run().catch(() => {
      if (on)
        setState((s) =>
          s?.id === look && s.frames.length
            ? { ...s, left: 0 }
            : { id: look, frames: [], left: 0, error: true },
        );
    });
    return () => {
      on = false;
    };
    // `look` stands for the map, its colors and the place.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [look, hour, tick]);

  const mine = state && state.id === look ? state : null;
  const frames = mine?.frames ?? NONE;
  const urls = frames.map((f) => f.url).join();
  const onTop = useRef(shown);
  useEffect(() => {
    onTop.current = shown;
  }, [shown]);

  // Its layers: one per picture, added as they come; then the ones no longer in the loop go.
  const gone = useRef<string[]>([]);
  useEffect(() => {
    const mp = map.current as M | null;
    if (!mp || !ready) return;
    const last = frames[frames.length - 1]?.valid;
    const top = frames.some((f) => f.valid === onTop.current)
      ? onTop.current
      : last;
    for (const f of frames) {
      const id = layerOf(f);
      const src = mp.getSource(id) as Pic | undefined;
      if (src) {
        src.updateImage({ url: f.url, coordinates: corners(NOAA_BOX) });
        continue;
      }
      mp.addSource(id, {
        type: "image",
        url: f.url,
        coordinates: corners(NOAA_BOX),
      });
      mp.addLayer(
        {
          id,
          type: "raster",
          source: id,
          paint: {
            "raster-opacity": f.valid === top ? opacity : 0,
            "raster-fade-duration": 0,
            "raster-opacity-transition": { duration: 350 },
          },
        },
        ["noaa-detail", ...OVER_RADAR].find((x) => mp.getLayer(x)),
      );
    }
    const ids = frames.map(layerOf);
    return () => {
      gone.current = ids;
    };
    // `urls` stands for the frames.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, ready, urls]);
  useEffect(() => {
    const mp = map.current as M | null;
    if (!mp || !ready) return;
    const keep = new Set(frames.map(layerOf));
    for (const id of gone.current)
      if (!keep.has(id)) {
        if (mp.getLayer(id)) mp.removeLayer(id);
        if (mp.getSource(id)) mp.removeSource(id);
      }
    gone.current = [];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, ready, urls]);

  // Zoomed in and standing still: the view alone is redrawn, down to NOAA's own half mile.
  const [view, setView] = useState<number[] | null>(null);
  useEffect(() => {
    const mp = map.current as M | null;
    if (!mp || !ready || !m) return;
    const seen = () => {
      const b = mp.getBounds();
      const [w, so, e, n] = [
        b.getWest(),
        b.getSouth(),
        b.getEast(),
        b.getNorth(),
      ];
      // Snapped to half degrees, so a nudge of the map doesn't ask for a new picture.
      const box = [
        Math.max(NOAA_BOX[0], Math.floor(w * 2) / 2),
        Math.max(NOAA_BOX[1], Math.floor(so * 2) / 2),
        Math.min(NOAA_BOX[2], Math.ceil(e * 2) / 2),
        Math.min(NOAA_BOX[3], Math.ceil(n * 2) / 2),
      ];
      const [wide, tall] = [box[2] - box[0], box[3] - box[1]];
      setView((v) =>
        wide <= 0 || tall <= 0 || wide > 22 || tall > 22
          ? null
          : v?.join() === box.join()
            ? v
            : box,
      );
    };
    seen();
    mp.on("moveend", seen);
    return () => {
      mp.off("moveend", seen);
    };
  }, [map, ready, m]);

  const now = frames.find((f) => f.valid === shown) ?? frames.at(-1) ?? null;
  const sharp = m && paused && view && now ? `${now.key}|${view}|${paint}` : "";
  useEffect(() => {
    const mp = map.current as M | null;
    if (!mp || !ready || !sharp || !m || !view || !now) return;
    let on = true;
    let url = "";
    const base = layerOf(now);
    const dim = (v: number) =>
      mp.getLayer(base) && mp.setPaintProperty(base, "raster-opacity", v);
    // The wide picture steps aside under the sharp one, and comes back while the map moves.
    const back = () => on && dim(opacity);
    drawNoaa(m, now.key, colors, view, 1600)
      .then((r) => {
        if (!on) return;
        url = URL.createObjectURL(r.png);
        const at = { url, coordinates: corners(view) };
        const src = mp.getSource("noaa-detail") as Pic | undefined;
        if (src) src.updateImage(at);
        else {
          mp.addSource("noaa-detail", { type: "image", ...at });
          mp.addLayer(
            {
              id: "noaa-detail",
              type: "raster",
              source: "noaa-detail",
              paint: {
                "raster-opacity": opacity,
                "raster-fade-duration": 0,
                "raster-opacity-transition": { duration: 0 },
              },
            },
            OVER_RADAR.find((x) => mp.getLayer(x)),
          );
        }
        const settled = () => {
          mp.off("idle", settled);
          if (on) dim(0);
        };
        mp.on("idle", settled);
        mp.on("movestart", back);
      })
      .catch(() => {});
    return () => {
      on = false;
      try {
        mp.off("movestart", back);
        if (mp.getLayer("noaa-detail")) mp.removeLayer("noaa-detail");
        if (mp.getSource("noaa-detail")) mp.removeSource("noaa-detail");
        if (onTop.current === now.valid || !onTop.current) dim(opacity);
      } catch {
        /* the map is already gone */
      }
      if (url) setTimeout(() => URL.revokeObjectURL(url), 15000);
    };
    // `sharp` stands for the file, the view and the colors.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, ready, sharp]);

  return {
    frames,
    now,
    /** Nothing to show yet. */
    loading: !!m && !mine,
    left: mine?.left ?? 0,
    error: !!mine?.error,
  };
}
const NONE: NoaaFrame[] = [];
