import {
  clock,
  coneOf,
  placeIn,
  tagLine,
  way,
  type Storm,
} from "@/lib/radar/storms";

/** As much of either map engine as the tracker touches. */
export type StormMap = {
  addSource: (id: string, src: object) => void;
  getSource: (id: string) => { setData?: (d: object) => void } | undefined;
  removeSource: (id: string) => void;
  addLayer: (l: object, before?: string) => void;
  getLayer: (id: string) => unknown;
  removeLayer: (id: string) => void;
  setFilter: (id: string, f: unknown) => void;
  getContainer: () => HTMLElement;
  setPaintProperty: (id: string, k: string, v: unknown) => void;
  setLayoutProperty: (id: string, k: string, v: unknown) => void;
  addImage: (id: string, img: ImageData, o: object) => void;
  hasImage: (id: string) => boolean;
  removeImage: (id: string) => void;
  getZoom: () => number;
  fitBounds: (b: [[number, number], [number, number]], o: object) => void;
  easeTo: (o: object) => void;
  queryRenderedFeatures: (
    box: [[number, number], [number, number]],
    o: object,
  ) => { properties: { id?: string } | null }[];
  on: (e: "click", f: (e: Tap) => void) => void;
  off: (e: "click", f: (e: Tap) => void) => void;
};
export type Tap = {
  point: { x: number; y: number };
  lngLat: { lng: number; lat: number };
};

const DOTS = 3;
function paint(size: number, f: (c: CanvasRenderingContext2D) => void) {
  const el = document.createElement("canvas");
  el.width = el.height = size * DOTS;
  const c = el.getContext("2d")!;
  c.scale(DOTS, DOTS);
  f(c);
  return c.getImageData(0, 0, el.width, el.height);
}

/** One storm's disc: an arrow the way it's going (a dot while it has none), spin marks around it. */
const disc = (color: string, arrow: boolean, spin: boolean, hot: boolean) =>
  paint(44, (c) => {
    const o = 22;
    const g = c.createRadialGradient(o, o, 8, o, o, 21);
    g.addColorStop(0, hot ? color : "rgba(4,5,10,.7)");
    g.addColorStop(1, "rgba(4,5,10,0)");
    c.globalAlpha = hot ? 0.5 : 1;
    c.fillStyle = g;
    c.fillRect(0, 0, 44, 44);
    c.globalAlpha = 1;
    c.beginPath();
    c.arc(o, o, 11, 0, 7);
    c.fillStyle = "rgba(8,9,16,.94)";
    c.fill();
    c.lineWidth = 2.2;
    c.strokeStyle = color;
    c.stroke();
    c.fillStyle = color;
    c.beginPath();
    if (arrow) {
      c.moveTo(o, o - 7);
      c.lineTo(o + 5.2, o + 5.6);
      c.lineTo(o, o + 2.6);
      c.lineTo(o - 5.2, o + 5.6);
      c.closePath();
    } else c.arc(o, o, 3.6, 0, 7);
    c.fill();
    if (!spin) return;
    c.lineCap = "round";
    c.lineWidth = 2;
    for (const turn of [0, Math.PI]) {
      const end = turn + 0.15;
      c.beginPath();
      c.arc(o, o, 16, end, turn + 1.9);
      c.stroke();
      // Counterclockwise, the way nearly every storm here turns.
      const x = o + 16 * Math.cos(end);
      const y = o + 16 * Math.sin(end);
      c.beginPath();
      c.moveTo(
        x - 4.4 * Math.cos(end + 0.6),
        y - 4.4 * Math.sin(end + 0.6) + 2,
      );
      c.lineTo(x, y);
      c.lineTo(x + 3.4 * Math.cos(end + 1), y + 3.4 * Math.sin(end + 1) + 1.4);
      c.stroke();
    }
  });
/** A glass tag that stretches around its words, with the storm's color down one side. */
const pill = (color: string) =>
  paint(28, (c) => {
    c.beginPath();
    c.roundRect(1, 1, 26, 26, 8);
    c.fillStyle = "rgba(8,9,16,.86)";
    c.fill();
    c.lineWidth = 1;
    c.strokeStyle = "rgba(255,255,255,.2)";
    c.stroke();
    c.beginPath();
    c.roundRect(4, 6, 2.6, 16, 1.3);
    c.fillStyle = color;
    c.fill();
  });
const STRETCH = {
  pixelRatio: DOTS,
  stretchX: [[12 * DOTS, 18 * DOTS]],
  stretchY: [[11 * DOTS, 17 * DOTS]],
  content: [10 * DOTS, 5 * DOTS, 22 * DOTS, 23 * DOTS],
};

const none = { type: "FeatureCollection", features: [] as object[] };
const SOURCES = [
  "storms",
  "storm-lines",
  "storm-way",
  "storm-ghost",
  "storm-spot",
];
const NAMES = (colors: string[]) =>
  colors.flatMap((_, i) => [
    `storm-pill-${i + 1}`,
    ...["arrow", "dot"].flatMap((k) =>
      [0, 1].map((spin) => `storm-${i + 1}-${k}-${spin}`),
    ),
  ]);

/** Every storm has a tag close up; farther out, the strong ones do. */
const tagged = (close: number) => [
  "step",
  ["zoom"],
  [">", ["get", "level"], 1],
  close,
  [">", ["get", "level"], 0],
];

/** Puts the tracker's pictures and layers on the map; the answer takes them all off again. */
export function addStorms(m: StormMap, colors: string[], font: string[]) {
  const [c1, c2, c3, c4] = colors;
  const tint = ["match", ["get", "level"], 2, c2, 3, c3, 4, c4, c1];
  colors.forEach((c, i) => {
    const put = (id: string, img: ImageData, o: object) => {
      if (m.hasImage(id)) m.removeImage(id);
      m.addImage(id, img, o);
    };
    put(`storm-pill-${i + 1}`, pill(c), STRETCH);
    for (const arrow of [true, false])
      for (const spin of [false, true])
        put(
          `storm-${i + 1}-${arrow ? "arrow" : "dot"}-${+spin}`,
          disc(c, arrow, spin, i === 3),
          { pixelRatio: DOTS },
        );
  });
  for (const id of SOURCES) m.addSource(id, { type: "geojson", data: none });
  const words = { "text-font": font, "text-size": 12.5 };
  const halo = {
    "text-color": "#ffffff",
    "text-halo-color": "rgba(5,6,10,.9)",
    "text-halo-width": 1.6,
  };
  const layers = [
    {
      id: "storm-cone",
      type: "fill",
      source: "storm-way",
      filter: ["==", ["geometry-type"], "Polygon"],
      paint: { "fill-color": tint, "fill-opacity": 0.2 },
    },
    {
      id: "storm-lines",
      type: "line",
      source: "storm-lines",
      minzoom: 5.4,
      layout: { "line-cap": "round" },
      paint: {
        "line-color": tint,
        "line-width": 2.4,
        "line-opacity": 0.8,
        "line-dasharray": [0, 2.3],
      },
    },
    {
      id: "storm-way",
      type: "line",
      source: "storm-way",
      filter: ["==", ["geometry-type"], "LineString"],
      layout: { "line-cap": "round" },
      paint: {
        "line-color": "#ffffff",
        "line-width": 4.4,
        "line-dasharray": [0, 1.9],
      },
    },
    {
      id: "storm-faint",
      type: "circle",
      source: "storms",
      minzoom: 6.6,
      filter: ["==", ["get", "level"], 0],
      paint: {
        "circle-radius": 3.4,
        "circle-color": c1,
        "circle-opacity": 0.55,
        "circle-stroke-color": "rgba(5,6,10,.8)",
        "circle-stroke-width": 1.2,
      },
    },
    {
      id: "storm-disc",
      type: "symbol",
      source: "storms",
      filter: [">", ["get", "level"], 0],
      layout: {
        "icon-image": ["get", "disc"],
        // The ones to watch stand out from the showers around them.
        "icon-size": [
          "interpolate",
          ["linear"],
          ["zoom"],
          3,
          0.6,
          6,
          ["match", ["get", "level"], 1, 0.6, 0.88],
          9,
          1,
        ],
        "icon-rotate": ["get", "to"],
        "icon-rotation-alignment": "map",
        "icon-allow-overlap": ["step", ["zoom"], false, 6, true],
        "icon-padding": 0,
        "symbol-sort-key": ["get", "order"],
      },
    },
    {
      id: "storm-tag",
      type: "symbol",
      source: "storms",
      minzoom: 5,
      filter: tagged(7),
      layout: {
        ...words,
        "text-field": [
          "step",
          ["zoom"],
          ["get", "t1"],
          6.4,
          [
            "format",
            ["get", "t1"],
            {},
            ["case", ["==", ["get", "t2"], ""], "", "\n"],
            {},
            ["get", "t2"],
            { "font-scale": 0.84, "text-color": "#c6d0e4" },
          ],
        ],
        "text-justify": "left",
        "text-max-width": 15,
        "text-line-height": 1.15,
        "text-variable-anchor": ["left", "right", "bottom", "top"],
        "text-radial-offset": 1.7,
        "text-padding": 4,
        "icon-image": [
          "concat",
          "storm-pill-",
          ["to-string", ["get", "level"]],
        ],
        "icon-text-fit": "both",
        "icon-text-fit-padding": [2, 4, 2, 3],
        "symbol-sort-key": ["get", "order"],
      },
      paint: { "text-color": "#ffffff" },
    },
    {
      id: "storm-ticks",
      type: "symbol",
      source: "storm-way",
      filter: ["==", ["geometry-type"], "Point"],
      layout: {
        ...words,
        "text-field": ["get", "t"],
        "text-size": 12,
        "text-anchor": "left",
        "text-offset": [0.9, 0],
        "text-allow-overlap": true,
      },
      paint: halo,
    },
    {
      id: "storm-ghost",
      type: "symbol",
      source: "storm-ghost",
      layout: {
        "icon-image": ["get", "disc"],
        "icon-size": 1.12,
        "icon-rotate": ["get", "to"],
        "icon-rotation-alignment": "map",
        "icon-allow-overlap": true,
        "icon-ignore-placement": true,
      },
    },
    {
      id: "storm-spot",
      type: "circle",
      source: "storm-spot",
      paint: {
        "circle-radius": 7,
        "circle-color": "rgba(8,9,16,.6)",
        "circle-stroke-color": "#ffffff",
        "circle-stroke-width": 2.6,
      },
    },
    {
      id: "storm-spot-name",
      type: "symbol",
      source: "storm-spot",
      layout: {
        ...words,
        "text-field": ["get", "name"],
        "text-size": 14,
        "text-anchor": "bottom",
        "text-offset": [0, -0.9],
        "text-allow-overlap": true,
      },
      paint: halo,
    },
  ];
  for (const l of layers) m.addLayer(l);
  return () => {
    try {
      for (const l of layers) if (m.getLayer(l.id)) m.removeLayer(l.id);
      for (const id of SOURCES) if (m.getSource(id)) m.removeSource(id);
      for (const id of NAMES(colors)) if (m.hasImage(id)) m.removeImage(id);
    } catch {
      /* the map has closed */
    }
  };
}
/** What a tap can land on. */
export const TAPS = ["storm-disc", "storm-tag", "storm-faint"];

const put = (m: StormMap, id: string, features: object[]) =>
  m.getSource(id)?.setData?.({ type: "FeatureCollection", features });
const point = (at: { lat: number; lon: number }, properties: object) => ({
  type: "Feature",
  geometry: { type: "Point", coordinates: [at.lon, at.lat] },
  properties,
});
const discOf = (s: Storm) =>
  `storm-${Math.max(1, s.level)}-${s.mph < 4 ? "dot" : "arrow"}-${s.spin ? 1 : 0}`;
export const pace = (s: Storm) =>
  s.mph === 0
    ? "New"
    : s.mph < 4
      ? "Barely moving"
      : `${Math.round(s.mph)} mph ${way(s.to)}`;

/** Every storm's disc and tag, and a dotted line to where it will be in half an hour. */
export function showStorms(m: StormMap, list: Storm[]) {
  put(
    m,
    "storms",
    list.map((s, order) =>
      point(s, {
        id: s.id,
        level: s.level,
        order,
        to: s.mph < 4 ? 0 : s.to,
        disc: discOf(s),
        t1: pace(s),
        t2: tagLine(s),
      }),
    ),
  );
  put(
    m,
    "storm-lines",
    list
      .filter((s) => s.level && s.mph >= 4)
      .map((s) => {
        const b = placeIn(s, 30);
        return {
          type: "Feature",
          geometry: {
            type: "LineString",
            coordinates: [
              [s.lon, s.lat],
              [b.lon, b.lat],
            ],
          },
          properties: { level: s.level },
        };
      }),
  );
}

/** The storm being looked at: where it could go, its path, and the clock along it. */
export function showWay(
  m: StormMap,
  s: Storm | null,
  at: number,
  until: number,
) {
  if (!s || s.mph < 4) return put(m, "storm-way", []);
  const end = placeIn(s, until);
  const ticks = [];
  for (let k = 15; k <= until; k += 15)
    ticks.push(point(placeIn(s, k), { t: clock(at + k * 60_000) }));
  put(m, "storm-way", [
    {
      type: "Feature",
      geometry: { type: "Polygon", coordinates: [coneOf(s, until)] },
      properties: { level: s.level },
    },
    {
      type: "Feature",
      geometry: {
        type: "LineString",
        coordinates: [
          [s.lon, s.lat],
          [end.lon, end.lat],
        ],
      },
      properties: { level: s.level },
    },
    ...ticks,
  ]);
}

/**
 * With one storm open the others step back, so its path reads clearly. `close` is the zoom plain
 * storms get their tags from: over one radar's own picture the rain itself comes first.
 */
export function focusOn(m: StormMap, id: string | null, close = 7) {
  if (!m.getLayer("storm-tag")) return;
  const mine = ["==", ["get", "id"], id ?? ""];
  m.setFilter("storm-tag", id ? mine : tagged(close));
  m.setPaintProperty(
    "storm-disc",
    "icon-opacity",
    id ? ["case", mine, 1, 0.42] : 1,
  );
  m.setLayoutProperty("storm-lines", "visibility", id ? "none" : "visible");
}

/** The tags say where storms are now: they step out while the radar shows an earlier hour. */
export function fadeStorms(m: StormMap, on: boolean) {
  if (!m.getLayer("storm-tag")) return;
  const set = (id: string, k: string, v: number) =>
    m.setPaintProperty(id, k, on ? 0 : v);
  set("storm-tag", "icon-opacity", 1);
  set("storm-tag", "text-opacity", 1);
  set("storm-lines", "line-opacity", 0.8);
  set("storm-faint", "circle-opacity", 0.55);
  set("storm-faint", "circle-stroke-opacity", 1);
  if (on) m.setPaintProperty("storm-disc", "icon-opacity", 0);
}

/** The same storm's disc, some minutes down its path. */
export const showGhost = (m: StormMap, s: Storm | null, min: number) =>
  put(
    m,
    "storm-ghost",
    s && s.mph >= 4 && min > 0.4
      ? [point(placeIn(s, min), { disc: discOf(s), to: s.to })]
      : [],
  );
export const showSpot = (
  m: StormMap,
  spot: { lat: number; lon: number; name: string } | null,
) => put(m, "storm-spot", spot ? [point(spot, { name: spot.name })] : []);

/** The corners of a storm's path, for the camera and the town list. */
export function boxOf(
  s: Storm,
  until: number,
): [number, number, number, number] {
  const ring = s.mph < 4 ? [[s.lon, s.lat]] : coneOf(s, until);
  const x = ring.map((p) => p[0]);
  const y = ring.map((p) => p[1]);
  return [
    Math.min(...x) - 0.08,
    Math.min(...y) - 0.08,
    Math.max(...x) + 0.08,
    Math.max(...y) + 0.08,
  ];
}
