import { SITES } from "@/features/replay/radar/level2/sites";

/** The radars themselves on the map, each one a tap away. */
export const DOTS = "site-dots";
const NAMES = "site-names";
type Mp = {
  addSource: (id: string, s: object) => void;
  getSource: (id: string) => unknown;
  removeSource: (id: string) => void;
  addLayer: (l: object, before?: string) => void;
  getLayer: (id: string) => unknown;
  removeLayer: (id: string) => void;
  on: (e: string, f: (x: never) => void) => void;
  off: (e: string, f: (x: never) => void) => void;
  queryRenderedFeatures: (
    box: unknown,
    o: { layers: string[] },
  ) => { properties: Record<string, unknown> | null }[];
};
export type Dots = {
  mark: (on: string, silent: string[]) => void;
  remove: () => void;
};

const shapes = (on: string, silent: string[]) => ({
  type: "FeatureCollection" as const,
  features: SITES.map((s) => ({
    type: "Feature" as const,
    geometry: { type: "Point" as const, coordinates: [s.lon, s.lat] },
    properties: {
      id: s.id,
      text: s.id === on ? `${s.name}` : s.id,
      kind: s.id === on ? 2 : silent.includes(s.id) ? 0 : 1,
    },
  })),
});

export function addDots(
  map: unknown,
  provider: string,
  onPick: (id: string) => void,
): Dots {
  const m = map as Mp;
  m.addSource(DOTS, { type: "geojson", data: shapes("", []) });
  m.addLayer({
    id: DOTS,
    type: "circle",
    source: DOTS,
    minzoom: 4.5,
    paint: {
      "circle-radius": ["match", ["get", "kind"], 2, 6.5, 4],
      "circle-color": ["match", ["get", "kind"], 2, "#ffffff", "#0b0d16"],
      "circle-stroke-width": ["match", ["get", "kind"], 2, 3.5, 2],
      "circle-stroke-color": [
        "match",
        ["get", "kind"],
        2,
        "#0b0d16",
        0,
        "#6c7488",
        "#dfe7f5",
      ],
    },
  });
  m.addLayer({
    id: NAMES,
    type: "symbol",
    source: DOTS,
    minzoom: 5.4,
    layout: {
      "text-field": ["get", "text"],
      "text-font":
        provider === "mapbox"
          ? ["DIN Pro Bold", "Arial Unicode MS Bold"]
          : ["Noto Sans Bold"],
      "text-size": ["match", ["get", "kind"], 2, 13, 11],
      "text-offset": [0, 0.95],
      "text-anchor": "top",
      "text-optional": true,
    },
    paint: {
      "text-color": ["match", ["get", "kind"], 0, "#8c94a8", "#eef3fc"],
      "text-halo-color": "rgba(6, 8, 15, 0.92)",
      "text-halo-width": 1.6,
    },
  });
  const tap = (e: { point: { x: number; y: number } }) => {
    const { x, y } = e.point;
    const hit = m.queryRenderedFeatures(
      [
        [x - 16, y - 16],
        [x + 16, y + 16],
      ],
      { layers: [DOTS] },
    )[0]?.properties;
    if (hit && hit.kind !== 2) onPick(String(hit.id));
  };
  m.on("click", tap as never);
  return {
    mark: (on, silent) =>
      (
        m.getSource(DOTS) as { setData: (d: object) => void } | undefined
      )?.setData(shapes(on, silent)),
    remove: () => {
      try {
        m.off("click", tap as never);
        for (const l of [NAMES, DOTS]) if (m.getLayer(l)) m.removeLayer(l);
        if (m.getSource(DOTS)) m.removeSource(DOTS);
      } catch {
        /* the map is already gone */
      }
    },
  };
}
