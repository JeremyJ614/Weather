import { rgba } from "./palette";
import { DATA_ANCHOR, type Layer, type Spec } from "./types";

/**
 * The road network every basemap carries (owner, 2026-12-17): interstates and highways from
 * regional zoom, then secondary roads, streets and service roads as the map closes in, with
 * route numbers and street names, and state names at country zoom. It reads the vector tiles
 * the style already loads (OpenFreeMap on MapLibre and the open styles, Mapbox Streets on
 * Mapbox), so it costs no new requests, and it drapes on 3D terrain like any line. Roads sit
 * just above the weather data (so a chase route is drawn on them) and below borders and names;
 * their colors follow the style's own town names and halos, which the owner edits in
 * Admin → Map & data colors.
 */
type Kind = "omt" | "mb";

const zoom = (...stops: number[]) => [
  "interpolate",
  ["exponential", 1.5],
  ["zoom"],
  ...stops,
];
const cls = (list: string[]) => ["match", ["get", "class"], list, true, false];

/** Road classes in each tile schema, by tier. */
const CLASSES: Record<
  Kind,
  Record<"motor" | "major" | "mid" | "minor" | "service", string[]>
> = {
  omt: {
    motor: ["motorway"],
    major: ["trunk", "primary"],
    mid: ["secondary", "tertiary"],
    minor: ["minor"],
    service: ["service", "track"],
  },
  mb: {
    motor: ["motorway"],
    major: ["trunk", "primary"],
    mid: ["secondary", "tertiary"],
    minor: ["street", "street_limited"],
    service: ["service", "track"],
  },
};

const FONTS: Record<Kind, { regular: string[]; bold: string[] }> = {
  omt: { regular: ["Noto Sans Regular"], bold: ["Noto Sans Bold"] },
  mb: {
    regular: ["DIN Pro Medium", "Arial Unicode MS Regular"],
    bold: ["DIN Pro Bold", "Arial Unicode MS Bold"],
  },
};

const hex = (v: unknown, fall: string) =>
  typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v : fall;

/** Route numbers as drivers read them: I-35, US 81, or the state's own number. */
const REF: Record<Kind, unknown> = {
  omt: [
    "case",
    ["!", ["has", "ref"]],
    "",
    ["==", ["get", "network"], "us-interstate"],
    ["concat", "I-", ["get", "ref"]],
    ["==", ["get", "network"], "us-highway"],
    ["concat", "US ", ["get", "ref"]],
    ["get", "ref"],
  ],
  mb: ["coalesce", ["get", "ref"], ""],
};

export function roadLayers(
  kind: Kind,
  src: string,
  line: string,
  halo: string,
  phone = false,
): {
  under: Layer[];
  names: Layer[];
} {
  const C = CLASSES[kind];
  const F = FONTS[kind];
  const sl = kind === "omt" ? "transportation" : "road";
  const nameSl = kind === "omt" ? "transportation_name" : "road";
  const base = { type: "line", source: src, "source-layer": sl };
  const notTunnel =
    kind === "omt"
      ? ["!=", ["get", "brunnel"], "tunnel"]
      : ["!=", ["get", "structure"], "tunnel"];
  const join = { "line-join": "round", "line-cap": "round" };
  const tier = (
    id: string,
    list: string[],
    min: number,
    width: number[],
    alpha: number,
    casing: boolean,
  ): Layer[] => {
    const filter = ["all", cls(list), notTunnel];
    const out: Layer[] = [];
    if (casing)
      out.push({
        ...base,
        id: `${id}-case`,
        minzoom: Math.max(min, 7),
        filter,
        layout: join,
        paint: {
          "line-color": rgba(halo, 0.85),
          "line-opacity": zoom(Math.max(min, 7), 0, Math.max(min, 7) + 1, 0.7),
          "line-width": zoom(...width.map((v, i) => (i % 2 ? v + 1.4 : v))),
        },
      });
    out.push({
      ...base,
      id,
      minzoom: min,
      filter,
      layout: join,
      paint: {
        "line-color": line,
        "line-opacity": zoom(min, 0, min + 0.8, alpha),
        "line-width": zoom(...width),
      },
    });
    return out;
  };

  const under: Layer[] = [
    ...tier("road-service", C.service, 13.5, [13.5, 0.4, 16, 1.6], 0.35, false),
    ...tier(
      "road-minor",
      C.minor,
      phone ? 12 : 11.5,
      [11.5, 0.35, 14, 1, 17, 3.6],
      0.36,
      true,
    ),
    ...tier(
      "road-mid",
      C.mid,
      phone ? 9 : 8.5,
      [8.5, 0.35, 11, 0.9, 14, 2.2, 17, 5.5],
      0.5,
      true,
    ),
    ...tier(
      "road-major",
      C.major,
      phone ? 6.5 : 6,
      [6, 0.4, 9, 0.9, 12, 1.9, 15, 4.5],
      0.7,
      true,
    ),
    ...tier(
      "road-motor",
      C.motor,
      4.5,
      [4.5, 0.35, 7, 0.8, 10, 1.6, 13, 3, 16, 6],
      0.85,
      true,
    ),
  ];

  const names: Layer[] = [
    {
      id: "road-ref",
      type: "symbol",
      source: src,
      "source-layer": nameSl,
      minzoom: 7,
      filter: ["all", cls([...C.motor, ...C.major]), ["has", "ref"]],
      layout: {
        "symbol-placement": "line",
        "symbol-spacing": phone ? 320 : 260,
        "text-field": REF[kind],
        "text-font": F.bold,
        "text-size": zoom(7, 9.5, 12, 11.5),
        "text-letter-spacing": 0.05,
        "text-rotation-alignment": "viewport",
        "text-pitch-alignment": "viewport",
        "text-padding": 6,
        "text-max-angle": 30,
      },
      paint: {
        "text-color": line,
        "text-halo-color": halo,
        "text-halo-width": 2,
      },
    },
    {
      id: "road-name",
      type: "symbol",
      source: src,
      "source-layer": nameSl,
      minzoom: 12.5,
      filter: cls([...C.major, ...C.mid, ...C.minor]),
      layout: {
        "symbol-placement": "line",
        "symbol-spacing": 320,
        "text-field": [
          "coalesce",
          ["get", "name:en"],
          ["get", "name_en"],
          ["get", "name"],
          "",
        ],
        "text-font": F.regular,
        "text-size": zoom(12.5, 10, 16, 13),
        "text-padding": 4,
        "text-max-angle": 30,
      },
      paint: {
        "text-color": rgba(line, 0.9),
        "text-halo-color": halo,
        "text-halo-width": 1.6,
      },
    },
  ];
  return { under, names };
}

/** State and province names at country zoom, quieter than the towns. */
function stateNames(
  kind: Kind,
  src: string,
  line: string,
  halo: string,
): Layer {
  const omt = kind === "omt";
  return {
    id: "state-name",
    type: "symbol",
    source: src,
    "source-layer": omt ? "place" : "place_label",
    minzoom: 3.6,
    maxzoom: 7.5,
    filter: ["==", ["get", "class"], "state"],
    layout: {
      "text-field": [
        "upcase",
        [
          "coalesce",
          ["get", "name:en"],
          ["get", "name_en"],
          ["get", "name"],
          "",
        ],
      ],
      "text-font": FONTS[kind].bold,
      "text-size": zoom(3.6, 9, 7, 12),
      "text-letter-spacing": 0.25,
      "text-max-width": 7,
      "text-padding": 4,
    },
    paint: {
      "text-color": rgba(line, 0.55),
      "text-halo-color": rgba(halo, 0.9),
      "text-halo-width": 1.4,
    },
  };
}

/**
 * Adds the road network to a built style: lines just above the data anchor, route numbers and
 * street names under the town names, state names after them (towns win a collision).
 */
export function withRoads(spec: Spec, phone = false): Spec {
  const kind: Kind | null = spec.sources.mb
    ? "mb"
    : spec.sources.omt
      ? "omt"
      : null;
  const at = spec.layers.findIndex((l) => l.id === DATA_ANCHOR);
  if (!kind || at < 0 || spec.layers.some((l) => l.id === "road-motor"))
    return spec;
  const town = spec.layers.find((l) => l.id === "c-a") as
    { paint?: Record<string, unknown> } | undefined;
  // A style with its own road color (Storm Glass, Data Glass, Paper Relief) keeps it.
  const own = spec.layers.find((l) => l.id === "roads") as
    { paint?: Record<string, unknown> } | undefined;
  const line = hex(
    own?.paint?.["line-color"],
    hex(town?.paint?.["text-color"], "#e8e2cf"),
  );
  const halo = hex(town?.paint?.["text-halo-color"], "#0b0d12");
  const { under, names } = roadLayers(kind, kind, line, halo, phone);
  // The old highway-only layers give way to the full network.
  const layers = spec.layers.filter((l) => l.id !== "roads");
  const anchor = layers.findIndex((l) => l.id === DATA_ANCHOR);
  layers.splice(anchor + 1, 0, ...under);
  const firstTown = layers.findIndex((l) => /^c-[abc]$/.test(l.id));
  layers.splice(firstTown < 0 ? layers.length : firstTown, 0, ...names);
  const lastTown = layers.reduce(
    (n, l, i) => (/^c-[abc]$/.test(l.id) ? i : n),
    -1,
  );
  layers.splice(
    lastTown < 0 ? layers.length : lastTown + 1,
    0,
    stateNames(kind, kind, line, halo),
  );
  return { ...spec, layers };
}
