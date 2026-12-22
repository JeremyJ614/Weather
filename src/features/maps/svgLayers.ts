import type { GeoJSONSource, Map as MaplibreMap } from "maplibre-gl";
import type { SvgGeo } from "./svgGeo";

/** Sources and layers for a national map's own drawing on a basemap (see `svgGeo`). */
const SRC = {
  fills: "sswx-n-fills",
  hatch: "sswx-n-hatch",
  lines: "sswx-n-lines",
  dots: "sswx-n-dots",
  labels: "sswx-n-labels",
} as const;
const HATCH = "sswx-hatch";

/** Line widths are the flat map's at the national view, growing gently as the map zooms in. */
const grow: unknown[] = [
  "interpolate",
  ["linear"],
  ["zoom"],
  3,
  ["get", "w"],
  6,
  ["*", ["get", "w"], 1.5],
  10,
  ["*", ["get", "w"], 2.4],
];

const LAYERS: Record<string, unknown>[] = [
  {
    id: "sswx-n-fill",
    type: "fill",
    source: SRC.fills,
    paint: {
      "fill-color": ["get", "f"],
      "fill-opacity": ["get", "o"],
      "fill-antialias": true,
    },
  },
  {
    id: "sswx-n-hatch",
    type: "fill",
    source: SRC.hatch,
    paint: { "fill-pattern": HATCH, "fill-opacity": ["get", "o"] },
  },
  {
    id: "sswx-n-line",
    type: "line",
    source: SRC.lines,
    filter: ["!=", ["get", "dash"], 1],
    layout: { "line-cap": "round", "line-join": "round" },
    paint: {
      "line-color": ["get", "c"],
      "line-opacity": ["get", "o"],
      "line-width": grow,
      "line-blur": [
        "case",
        ["==", ["get", "bl"], 1],
        ["*", ["get", "w"], 0.7],
        0,
      ],
    },
  },
  {
    id: "sswx-n-dash",
    type: "line",
    source: SRC.lines,
    filter: ["==", ["get", "dash"], 1],
    layout: { "line-join": "round" },
    paint: {
      "line-color": ["get", "c"],
      "line-opacity": ["get", "o"],
      "line-width": grow,
      "line-dasharray": [2, 2.5],
    },
  },
  {
    id: "sswx-n-dot",
    type: "circle",
    source: SRC.dots,
    paint: {
      "circle-radius": ["get", "r"],
      "circle-color": ["get", "f"],
      "circle-opacity": ["get", "fo"],
      "circle-stroke-color": ["get", "s"],
      "circle-stroke-opacity": ["get", "so"],
      "circle-stroke-width": ["get", "sw"],
      "circle-pitch-alignment": "map",
    },
  },
  {
    // Labels are pictures drawn in the page's own font (see labelImages), so a map label looks
    // exactly like the flat map's and needs no font from the basemap's glyph server.
    id: "sswx-n-label",
    type: "symbol",
    source: SRC.labels,
    layout: {
      "icon-image": ["get", "img"],
      "icon-anchor": ["get", "a"],
      "icon-offset": ["get", "ioff"],
      // Pages place their labels apart themselves (RiskCities sizes its boxes for the map).
      "icon-allow-overlap": true,
      "icon-ignore-placement": true,
      "symbol-sort-key": ["get", "k"],
      "icon-padding": 0,
    },
    paint: { "icon-opacity": ["get", "o"] },
  },
];

function hatchImage() {
  const n = 8;
  const c = document.createElement("canvas");
  c.width = c.height = n * 2;
  const g = c.getContext("2d")!;
  g.scale(2, 2);
  g.strokeStyle = "rgba(0,0,0,0.6)";
  g.lineWidth = 1.6;
  g.beginPath();
  for (const o of [-n, 0, n]) {
    g.moveTo(o, n);
    g.lineTo(o + n, 0);
  }
  g.stroke();
  return g.getImageData(0, 0, n * 2, n * 2);
}

/** The hatch pattern; a basemap swap drops images, so this runs again on each new style. */
export function ensureHatch(m: MaplibreMap) {
  if (!m.hasImage(HATCH)) m.addImage(HATCH, hatchImage(), { pixelRatio: 2 });
}

type LabelProps = {
  t: string;
  c: string;
  o: number;
  z: number;
  a: string;
  off: number[];
  h: string;
  hw: number;
  ho?: number;
  wt: number;
  ff?: string;
  fw?: string;
  ls?: number;
};

const R = 2;
/** One label as a picture (text with its halo), at twice the size for sharp edges. */
function labelPicture(p: LabelProps) {
  const font = `${p.fw || (p.wt ? "700" : "400")} ${p.z * R}px ${p.ff || "sans-serif"}`;
  const c = document.createElement("canvas");
  let g = c.getContext("2d")!;
  g.font = font;
  const ls = (p.ls || 0) * R;
  const tw = g.measureText(p.t).width + ls * Math.max(0, p.t.length - 1);
  const pad = Math.ceil(p.hw * R) + 2;
  c.width = Math.ceil(tw + pad * 2);
  c.height = Math.ceil(p.z * R * 1.3 + pad * 2);
  g = c.getContext("2d")!;
  g.font = font;
  if ("letterSpacing" in g)
    (g as unknown as { letterSpacing: string }).letterSpacing = `${ls}px`;
  g.textBaseline = "middle";
  g.lineJoin = "round";
  const y = c.height / 2 + p.z * R * 0.06;
  if (p.hw > 0) {
    g.globalAlpha = p.ho ?? 1;
    g.strokeStyle = p.h;
    g.lineWidth = p.hw * R * 2;
    g.strokeText(p.t, pad, y);
    g.globalAlpha = 1;
  }
  g.fillStyle = p.c;
  g.fillText(p.t, pad, y);
  return { data: g.getImageData(0, 0, c.width, c.height), pad: pad / R };
}

const fontsReady = new Map<string, Promise<unknown>>();
/** Waits (briefly) for the label fonts, so the first picture isn't in a fallback face. */
function loadFonts(list: LabelProps[]) {
  if (typeof document === "undefined" || !document.fonts)
    return Promise.resolve();
  const want = new Set(
    list.map((p) => `${p.fw || "700"} 16px ${p.ff || "sans-serif"}`),
  );
  return Promise.race([
    Promise.all(
      [...want].map((f) => {
        if (!fontsReady.has(f))
          fontsReady.set(
            f,
            document.fonts.load(f).catch(() => undefined),
          );
        return fontsReady.get(f);
      }),
    ),
    new Promise((ok) => setTimeout(ok, 1500)),
  ]);
}

const drawn = new Map<string, LabelProps>();
/** A basemap swap drops images: a label picture the map asks for is drawn again. */
export function labelMissing(m: MaplibreMap, id: string) {
  const p = drawn.get(id);
  if (p && !m.hasImage(id))
    m.addImage(id, labelPicture(p).data, { pixelRatio: R });
}

/** Adds each label's picture to the map and points the feature at it. */
function labelImages(m: MaplibreMap, fc: SvgGeo["labels"]) {
  return {
    ...fc,
    features: fc.features.map((f, k) => {
      const p = f.properties as unknown as LabelProps;
      const id = `sswx-l:${[p.t, p.c, p.z, p.h, p.hw, p.ho, p.ff, p.fw, p.ls].join("|")}`;
      let pad = (Math.ceil(p.hw * R) + 2) / R;
      drawn.set(id, p);
      if (!m.hasImage(id)) {
        const pic = labelPicture(p);
        pad = pic.pad;
        m.addImage(id, pic.data, { pixelRatio: R });
      }
      // text-offset was in ems; icon-offset is in pixels, and the picture has a halo margin.
      const dx =
        p.off[0] * p.z + (p.a === "left" ? -pad : p.a === "right" ? pad : 0);
      return {
        ...f,
        properties: {
          ...p,
          k,
          img: id,
          ioff: [dx, p.off[1] * p.z + 0.32 * p.z],
        },
      };
    }),
  };
}

/** The basemap's own place names would double ours ("Dallas" beside "DALLAS"), so they step aside. */
function basemapPlaces(m: MaplibreMap, show: boolean) {
  for (const l of m.getStyle()?.layers ?? []) {
    const sl = (l as { "source-layer"?: string })["source-layer"] ?? "";
    if (l.id.startsWith("sswx")) continue;
    if (
      !/^(place|place_label|settlement)/.test(sl) &&
      !/(city|town|village|settlement)/.test(l.id)
    )
      continue;
    if (
      /(state|country|continent|region|province|admin|water|ocean|sea)/.test(
        l.id,
      )
    )
      continue;
    if (l.type !== "symbol" && l.type !== "circle") continue;
    m.setLayoutProperty(l.id, "visibility", show ? "visible" : "none");
  }
}

/** Each map's newest paint, so labels that took a while never land over newer ones (bug 465:
 * one count for every map lost the labels of the first of two that drew together). */
const paintSeq = new WeakMap<MaplibreMap, number>();
/** Puts the drawing on the map (sources and layers once, then only new data); done once its labels are in. */
export function paintSvgGeo(m: MaplibreMap, g: SvgGeo): Promise<unknown> {
  let named: Promise<unknown> = Promise.resolve();
  ensureHatch(m);
  const seq = (paintSeq.get(m) ?? 0) + 1;
  paintSeq.set(m, seq);
  const hasLabels = g.labels.features.length > 0;
  basemapPlaces(m, !hasLabels);
  for (const k of Object.keys(SRC) as (keyof typeof SRC)[]) {
    const s = m.getSource(SRC[k]) as GeoJSONSource | undefined;
    if (k === "labels" && hasLabels) {
      // Labels land once their font is in (a moment at most).
      named = loadFonts(
        g.labels.features.map((f) => f.properties as unknown as LabelProps),
      ).then(() => {
        if (seq !== paintSeq.get(m)) return;
        try {
          (m.getSource(SRC.labels) as GeoJSONSource | undefined)?.setData(
            labelImages(m, g.labels) as never,
          );
        } catch {
          /* the style changed meanwhile: the next paint draws them */
        }
      });
      if (!s)
        m.addSource(SRC.labels, {
          type: "geojson",
          data: { type: "FeatureCollection", features: [] },
        });
      continue;
    }
    if (s) s.setData(g[k] as never);
    else
      m.addSource(SRC[k], {
        type: "geojson",
        data: g[k] as never,
        maxzoom: 12,
        tolerance: 0.25,
      });
  }
  for (const l of LAYERS)
    if (!m.getLayer(l.id as string)) m.addLayer(l as never);
  return named;
}
