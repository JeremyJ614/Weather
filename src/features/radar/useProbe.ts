"use client";

import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import type { Look, Probe } from "@/features/lens/probe";
import type { Colors } from "@/lib/colors/pick";
import type { NoaaMap } from "@/lib/radar/noaa";
import type { SiteMap } from "@/lib/radar/site";
import { five, every } from "@/lib/radar/glide";
import type { Raster } from "./glide/GlideLayer";
import type { Clock } from "./glide/clock";
import type { Glider } from "./glide/Glider";
import type { Turn } from "./site/feed";
import type { Site } from "@/features/replay/radar/level2/sites";
import { mosaicLook, noaaLook, siteLook } from "./probes";

export type Reads = {
  /** The player's own pictures, when it has any. */
  eye: () => ReturnType<Glider<Raster>["look"]>;
  /** It is what the map shows. */
  up: boolean;
  clock: Clock;
  /** Every scan at hand (ms), and NOAA's file for each. */
  times: number[];
  files: { key: string }[];
  /** The moment on the map when the player isn't what shows it, or how many minutes ago it was. */
  shown: number;
  behind?: number;
  turns: () => Turn[];
  radar: Site | null;
  motion: [number, number];
};

/** The map on screen, ready to be read by the inspector lens and the live key (upgrade 7.4). */
export function useProbe({
  map,
  ready,
  mosaic,
  noaa,
  one,
  own,
  paint,
  live,
  now,
  stamp,
}: {
  map: RefObject<unknown>;
  ready: boolean;
  /** Which kind of map it is; none of them is a ready-made picture, with nothing to read. */
  mosaic: boolean;
  noaa: NoaaMap | null;
  one: SiteMap | null;
  own?: Colors;
  paint: string[];
  /** Live radar: the graph is the loop's own hour. The past: the hour before the moment. */
  live: boolean;
  now: Reads;
  /** Changes when the picture on the map does. */
  stamp: string;
}): { look: Look | null; probe: Probe | null } {
  const look = useMemo(
    () =>
      one
        ? siteLook(one, own)
        : noaa
          ? noaaLook(noaa, paint)
          : mosaic
            ? mosaicLook()
            : null,
    [one, noaa, mosaic, own, paint],
  );
  const at = useRef(now);
  useEffect(() => {
    at.current = now;
  });
  const [probe, setProbe] = useState<Probe | null>(null);
  const radar = one ? (now.radar?.id ?? "") : "";
  const { up } = now;
  useEffect(() => {
    let on = true;
    const t = setTimeout(async () => {
      const mp = map.current;
      if (!ready || !mp || !look || (one && !radar))
        return setProbe((was) => (was ? null : was));
      const p = await import("./probes");
      if (!on) return;
      const base = {
        map: mp as never,
        eye: () => (at.current.up ? at.current.eye() : null),
        when: () => {
          const n = at.current;
          if (n.up) return n.clock.t;
          return (
            n.shown || five(Date.now() - 270_000) - (n.behind ?? 0) * 60_000
          );
        },
        listen: up ? at.current.clock.listen : undefined,
        live,
        times: () => at.current.times,
      };
      setProbe(
        one
          ? p.siteProbe({
              ...base,
              m: one,
              look,
              radar: at.current.radar!,
              turns: () => at.current.turns(),
              motion: () => at.current.motion,
              hint: live
                ? "Press play to see its last 40 minutes here"
                : "Play it to see its last hour here",
            })
          : noaa
            ? p.noaaProbe({
                ...base,
                m: noaa,
                look,
                files: () => at.current.files,
                hint: live
                  ? "Press play to see its last hour here"
                  : "Play it to see its last hour here",
              })
            : p.mosaicProbe({
                ...base,
                times: () =>
                  at.current.up || !live
                    ? at.current.times
                    : every(five(Date.now() - 270_000), 60, 5),
              }),
      );
    }, 0);
    return () => {
      on = false;
      clearTimeout(t);
    };
  }, [map, ready, look, one, noaa, radar, up, live, stamp]);
  return { look, probe: look && probe?.look === look ? probe : null };
}
