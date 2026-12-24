"use client";

import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import type { Look, Probe } from "@/features/lens/probe";
import { askMap } from "./frames";
import { modelLook, modelProbe, type Frames, type Mapped } from "./reader";

/** The model map on screen, ready for the inspector lens and the live key (upgrade 7.4). */
export function useModelProbe({
  map,
  ready,
  p,
  box,
  times,
  urls,
  at,
  playing,
  drawn,
  here,
  blobs,
  file,
}: {
  map: RefObject<unknown>;
  ready: boolean;
  p: Mapped | undefined;
  box: number[] | undefined;
  times: number[];
  urls: string[];
  /** The frame on the map. */
  at: number;
  playing: boolean;
  /** How many frames are here, and whether the one on the map is. */
  drawn: number;
  here: boolean;
  blobs: RefObject<Map<string, string>>;
  /** Where a frame's own numbers are. */
  file: (k: number) => Omit<Parameters<typeof askMap>[0], "ask">;
}): { look: Look | null; probe: Probe | null } {
  const look = useMemo(() => (p ? modelLook(p) : null), [p]);
  const now = useRef({ at, playing, file });
  const [ears] = useState(() => new Set<() => void>());
  useEffect(() => {
    now.current = { at, playing, file };
  });
  useEffect(() => {
    for (const f of ears) f();
  }, [ears, at, here]);
  const [probe, setProbe] = useState<Probe | null>(null);
  // The graph looks again as more of the run arrives.
  const more = drawn >= urls.length ? -1 : Math.floor(drawn / 8);
  const edges = box?.join() ?? "";
  useEffect(() => {
    const t = setTimeout(() => {
      const mp = map.current as Frames["map"] | null;
      if (!ready || !mp || !p || !look || !edges || !urls.length)
        return setProbe(null);
      setProbe(
        modelProbe({
          p,
          look,
          box: edges.split(",").map(Number),
          map: mp,
          times,
          pic: (k) => blobs.current.get(urls[k]),
          at: () => now.current.at,
          playing: () => now.current.playing,
          ask: (k, ask) =>
            askMap({ ...now.current.file(k), ask } as Parameters<
              typeof askMap
            >[0]),
          listen: (f) => {
            ears.add(f);
            return () => {
              ears.delete(f);
            };
          },
        }),
      );
    }, 0);
    return () => clearTimeout(t);
  }, [map, ready, p, look, edges, times, urls, blobs, ears, more]);
  return { look, probe: probe?.look === look ? probe : null };
}
