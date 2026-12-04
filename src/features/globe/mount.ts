import { latest, dataFetch } from "@/lib/data/branch";

/**
 * Mounts a globe (Planet Pulse, Jet Stream, Map or Merged) into an element without any page UI:
 * the TV's globe screens and its small spinning globe widgets use it.
 */
export type GlobeOpts = {
  globe: "pulse" | "jet" | "map" | "merge";
  look?: "dots" | "map" | "merge";
  level?: "jet" | "mid" | "low" | "sfc";
  lat?: number;
  lon?: number;
  dist?: number;
  stars?: boolean;
  spin?: number;
  pulse?: Record<string, string>;
  pixelRatio?: number;
  /** Place names on the map looks (on unless false). */
  labels?: boolean;
  /** Jet Stream wind colors, slowest to strongest (five hex colors); the globe's own otherwise. */
  windRamp?: string[];
};
export type GlobeApi = { dispose: () => void };

const b64 = (s: string) =>
  Uint8Array.from(atob(s), (c) => c.charCodeAt(0)).buffer;
let assets: Promise<{ dots: ArrayBuffer; mapinfo: unknown }> | null = null;
let winds: Promise<unknown> | null = null;

export async function mountGlobe(
  el: HTMLElement,
  o: GlobeOpts,
): Promise<GlobeApi & { noWinds: boolean }> {
  assets ??= Promise.all([
    fetch("/globe/land_dots.json").then((r) => r.json()),
    fetch("/globe/mapinfo.json").then((r) => r.json()),
  ]).then(([d, mapinfo]) => ({ dots: b64(d.b64), mapinfo }));
  const concept =
    o.globe === "pulse" ? "pulse" : o.globe === "jet" ? "jet" : "none";
  if (concept === "jet")
    winds ??= latest()
      .then((l) =>
        l?.globe
          ? dataFetch(l, "globe/winds.json").then((r) => r.json())
          : null,
      )
      .catch(() => null);
  const [THREE, { createGlobe }, a, data, w] = await Promise.all([
    import("three"),
    import("./engine"),
    assets,
    concept === "pulse"
      ? fetch("/api/globe/hazards").then((r) => r.json())
      : Promise.resolve({ hazards: [] }),
    concept === "jet" ? winds : Promise.resolve(null),
  ]);
  const look =
    o.globe === "map"
      ? "map"
      : o.globe === "merge"
        ? "merge"
        : (o.look ?? "dots");
  const api = createGlobe(THREE, el, {
    look,
    concept: concept === "jet" && !w ? "none" : concept,
    data,
    dots: a.dots,
    mapinfo: a.mapinfo,
    winds: w,
    level: o.level ?? "jet",
    haz: o.pulse ?? {},
    texture: "/globe/world_vip.webp",
    accent:
      getComputedStyle(document.documentElement)
        .getPropertyValue("--accent")
        .trim() || "#d9b76f",
    lat: o.lat ?? 33,
    lon: o.lon ?? -96,
    dist: o.dist ?? (look === "dots" ? 4.4 : 3.5),
    stars: o.stars,
    spin: o.spin,
    pixelRatio: o.pixelRatio,
    labels: o.labels,
    windRamp: o.windRamp,
  }) as unknown as GlobeApi;
  return {
    ...api,
    dispose: () => api.dispose(),
    noWinds: concept === "jet" && !w,
  };
}
