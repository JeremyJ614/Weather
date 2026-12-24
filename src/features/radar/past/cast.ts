import type { Colors } from "@/lib/colors/pick";
import { PRODUCTS, type Product } from "@/lib/radar/products";
import { MIN, type Box, type PastMap } from "@/lib/radar/past";
import type { Site } from "@/features/replay/radar/level2/sites";
import type { Turn } from "../site/feed";
import type { Cast } from "@/features/share/cast/types";

/**
 * The replay as something to share: the hour up to the moment on the map, in the same picture and
 * video designs as live radar, with that day's date on it, its real scans and its own warnings.
 */
export async function pastCast(d: {
  map: unknown;
  what: PastMap;
  prod: Product;
  colors?: Colors;
  paint: string[];
  /** The moment on the map. */
  at: number;
  times: number[];
  files: { key: string }[];
  boxes: Box[];
  warn: (event: string) => string;
  site: Site | null;
  motion: [number, number];
  turns: Turn[];
  hold: (t: Turn | null) => void;
  pause: () => void;
}): Promise<Cast> {
  const kit = await import("@/features/share/cast/casts");
  const { kind, noaa, site: look } = d.what;
  const hour = d.times
    .map((t, i) => ({ t, i }))
    .filter(({ t }) => t <= d.at + MIN && t >= d.at - 61 * MIN);
  // One radar's scans are 3 MB each: only the ones already here.
  const turns = d.turns.filter((t) => t.at <= d.at + MIN).slice(-13);
  const times =
    kind === "site" ? turns.map((t) => t.at) : hour.map(({ t }) => t);
  const base = {
    map: d.map,
    prod: kind === "mosaic" ? PRODUCTS[0] : d.prod,
    ids: [],
    opacity: 0.85,
    frames: times.map(String),
    at: times.length - 1,
    age: () => 0,
    pause: d.pause,
    restore: () => {},
  };
  const cast =
    kind === "site" && look && d.site
      ? await kit.siteCast({
          ...base,
          m: look,
          colors: d.colors,
          site: d.site,
          tilt: 0.5,
          turns,
          motion: d.motion,
          hold: d.hold,
        })
      : kind === "noaa" && noaa
        ? await kit.noaaCast({
            ...base,
            m: noaa,
            colors: d.paint,
            files: hour.map(({ i }) => d.files[i].key),
          })
        : await kit.radarCast({ ...base, bust: 0, moments: times });
  return {
    ...cast,
    live: false,
    flag: "Radar replay",
    time: (k) => new Date(times[k]),
    tag: () => "REPLAY",
    warnings: async () =>
      d.boxes
        .filter(
          (b) => b.to > times[0] && b.from <= times[times.length - 1] + MIN,
        )
        .map(({ id, event, rings, from, to }) => ({
          id,
          event,
          rings,
          from,
          to,
          color: d.warn(event),
        })),
  };
}
