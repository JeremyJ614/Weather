import type { Layer } from "./types";

/**
 * Dot Matrix data (docs/13 §2.4): an even grid of dots in Web Mercator meters (so the spacing is
 * even on screen), each carrying its elevation, built by scripts/maps/dot_grid.py into
 * public/maps/dots/. Five levels keep about 6 px between dots at every zoom: levels 0–2 come in
 * one file; levels 3–4 in 5° chunks loaded as they come into view.
 */
const LEVELS = 5;
/** Zoom where each level starts (level i shows from STARTS[i] to STARTS[i + 1]). */
const STARTS = [0, 3, 4, 5, 6];
const CHUNKED = [3, 4];
const BASE = "/maps/dots";

const EMPTY = { type: "FeatureCollection", features: [] as unknown[] };

export const dotSources = () =>
  Object.fromEntries(
    Array.from({ length: LEVELS }, (_, i) => [
      `dots-${i}`,
      { type: "geojson", data: EMPTY },
    ]),
  );

export function dotLayers(color: unknown, land: string): Layer[] {
  const layers: Layer[] = [
    {
      // Past zoom 8 the dots spread apart; plain land fades in under them.
      id: "dots-land",
      type: "fill",
      source: "mb",
      "source-layer": "country_boundaries",
      minzoom: 7.5,
      filter: ["==", ["get", "iso_3166_1"], "US"],
      paint: {
        "fill-color": land,
        "fill-opacity": ["interpolate", ["linear"], ["zoom"], 7.5, 0, 9, 1],
      },
    },
  ];
  for (let i = 0; i < LEVELS; i++) {
    const z = STARTS[i];
    const last = i === LEVELS - 1;
    layers.push({
      id: `dots-${i}`,
      type: "circle",
      source: `dots-${i}`,
      minzoom: z,
      ...(last ? {} : { maxzoom: STARTS[i + 1] }),
      paint: {
        "circle-radius": last
          ? [
              "interpolate",
              ["linear"],
              ["zoom"],
              z,
              1.45,
              z + 1,
              2.9,
              z + 2,
              4.2,
              z + 3,
              5,
            ]
          : [
              "interpolate",
              ["linear"],
              ["zoom"],
              STARTS[i + 1] - 1,
              1.45,
              STARTS[i + 1],
              2.9,
            ],
        "circle-color": color,
        "circle-opacity": last
          ? ["interpolate", ["linear"], ["zoom"], 8, 0.95, 9.5, 0]
          : 0.95,
        "circle-pitch-alignment": "map",
      },
    });
  }
  return layers;
}

type Pt = [number, number, number];
type Index = Record<string, string[]>;

const feature = ([x, y, e]: Pt) => ({
  type: "Feature",
  properties: { e: e * 10 },
  geometry: { type: "Point", coordinates: [x / 100, y / 100] },
});

/** Minimal surface both map libraries share for this. */
type DotMap = {
  getSource: (id: string) => unknown;
  getZoom: () => number;
  getBounds: () => {
    getWest: () => number;
    getEast: () => number;
    getSouth: () => number;
    getNorth: () => number;
  };
  on: (type: string, fn: () => void) => unknown;
  off: (type: string, fn: () => void) => unknown;
};
const setData = (m: DotMap, id: string, features: unknown[]) =>
  (
    m.getSource(id) as { setData?: (d: unknown) => void } | undefined
  )?.setData?.({ type: "FeatureCollection", features });

let base: Promise<Record<string, Pt[]>> | null = null;
let index: Promise<Index> | null = null;
const chunks = new Map<string, Promise<Pt[]>>();
const json = <T>(url: string) =>
  fetch(url).then((r) =>
    r.ok ? (r.json() as Promise<T>) : Promise.reject(r.status),
  );

/** Fills the dot sources and keeps the visible chunks loaded. Returns a cleanup. */
export function attachDots(map: unknown): () => void {
  const m = map as DotMap;
  let live = true;
  base ??= json<Record<string, Pt[]>>(`${BASE}/base.json`).catch((e) => {
    base = null;
    throw e;
  });
  index ??= json<Index>(`${BASE}/index.json`).catch((e) => {
    index = null;
    throw e;
  });
  base
    .then((b) => {
      if (!live) return;
      for (let i = 0; i < LEVELS; i++)
        if (!CHUNKED.includes(i) && b[i])
          setData(m, `dots-${i}`, b[i].map(feature));
    })
    .catch(() => {});

  const shown: Record<number, string> = {};
  const update = () => {
    const z = m.getZoom();
    const b = m.getBounds();
    for (const lvl of CHUNKED) {
      if (z < STARTS[lvl] - 0.2) continue;
      // Chunks are 5° cells keyed by their south-west corner.
      const x0 = Math.floor((b.getWest() + 180) / 5),
        x1 = Math.floor((b.getEast() + 180) / 5);
      const y0 = Math.floor((b.getSouth() + 90) / 5),
        y1 = Math.floor((b.getNorth() + 90) / 5);
      if ((x1 - x0 + 1) * (y1 - y0 + 1) > 40) continue;
      index
        ?.then((idx) => {
          const have = new Set(idx[lvl] ?? []);
          const keys: string[] = [];
          for (let x = x0; x <= x1; x++)
            for (let y = y0; y <= y1; y++)
              if (have.has(`${x}_${y}`)) keys.push(`${x}_${y}`);
          const sig = keys.join(",");
          if (shown[lvl] === sig) return;
          return Promise.all(
            keys.map((k) => {
              const id = `${lvl}/${k}`;
              let p = chunks.get(id);
              if (!p) {
                p = json<Pt[]>(`${BASE}/${id}.json`).catch(() => []);
                chunks.set(id, p);
              }
              return p;
            }),
          ).then((parts) => {
            if (!live) return;
            shown[lvl] = sig;
            setData(m, `dots-${lvl}`, parts.flat().map(feature));
          });
        })
        .catch(() => {});
    }
  };
  m.on("moveend", update);
  update();
  return () => {
    live = false;
    m.off("moveend", update);
  };
}
