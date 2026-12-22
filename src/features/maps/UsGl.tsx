"use client";

import { useEffect, useRef } from "react";
import type { ImageSource, Map as MaplibreMap } from "maplibre-gl";
import { WeatherMap, type ReadyMap } from "@/features/map/WeatherMap";
import { mapShot } from "@/features/map/snapshot";
import type { StyleId } from "@/features/map/styles/types";
import { TERRAIN_SOURCE } from "@/features/map/styles/types";
import { warpedUrl, type Warped } from "@/lib/map/albersWarp";
import { MAP_H, MAP_W, project, unproject } from "@/lib/map/usAlbers";
import { addFrames, type Frames } from "./frames";
import { geoJson } from "./geoFeed";
import { paintGeo } from "./geoLayers";
import type { GeoIn, GeoOut } from "./geoWork";
import type { SvgGeo } from "./svgGeo";
import { ensureHatch, labelMissing, paintSvgGeo } from "./svgLayers";

/** What the national map's page can ask of the real map under it. */
export type GlHandle = {
  shot: () => Promise<HTMLCanvasElement>;
  zoomIn: () => void;
  zoomOut: () => void;
  reset: () => void;
};
type Box = { x: number; y: number; w: number };

/** The lower 48 with a little sea around it: where the map opens. */
const CONUS: [[number, number], [number, number]] = [
  [-125.5, 24],
  [-66, 49.8],
];

/** Fits the map to a part of the Albers canvas (the pages' own view and focus boxes). */
function fitBox(m: MaplibreMap, v: Box, ms: number) {
  const h = (v.w * MAP_H) / MAP_W;
  const q = [
    unproject(v.x, v.y),
    unproject(v.x + v.w, v.y),
    unproject(v.x, v.y + h),
    unproject(v.x + v.w, v.y + h),
  ];
  const lon = q.map((p) => p.lon);
  const lat = q.map((p) => p.lat);
  m.fitBounds(
    [
      [Math.min(...lon), Math.min(...lat)],
      [Math.max(...lon), Math.max(...lat)],
    ],
    { duration: ms, padding: 0 },
  );
}

/** Pan and zoom only while the viewer asked for it ("Zoom & pan"), so the page still scrolls. */
function lock(m: MaplibreMap, on: boolean, tilt = false) {
  for (const h of [
    m.dragPan,
    m.scrollZoom,
    m.touchZoomRotate,
    m.doubleClickZoom,
  ])
    if (on) h.enable();
    else h.disable();
  // A tilted view can be turned and tipped; the flat one stays north up.
  if (on && tilt) {
    m.dragRotate.enable();
    m.touchZoomRotate.enableRotation();
    m.touchPitch.enable();
  } else {
    m.dragRotate.disable();
    m.touchZoomRotate.disableRotation();
    m.touchPitch.disable();
  }
}
/** Pitch of the tilted (3D) view. */
const TILT = 58;
/** Below this zoom the country is too small for relief to show, so terrain stays off. */
const RELIEF_FROM = 4.6;

/**
 * The national maps (`UsMap`) on a real basemap. The page's own drawing is resampled onto the
 * map's projection by `UsMap` (`picture`) and laid over any of the Admin → Maps basemaps; taps,
 * view and focus come back in the page's Albers canvas units, so its code does not change.
 */
export default function UsGl({
  style,
  label,
  picture,
  vec,
  geo,
  relief,
  tilt,
  live,
  maxZoom,
  view,
  focus,
  onTap,
  onView,
  onHandle,
  onPainted,
  nation,
  onFrames,
}: {
  style: StyleId;
  page: string;
  label: string;
  picture: Warped | null;
  /** The page's drawing as native layers (preferred over `picture`). */
  vec?: SvgGeo | null;
  /** The page's tracks and warnings as real geometry, drawn natively instead of `picture`; `null` is nothing yet. */
  geo?: GeoIn | null;
  /** 3D terrain on (from zoom 4.6 in), with tracks following the ground. */
  relief?: boolean;
  /** The tipped, turnable 3D view. */
  tilt?: boolean;
  live: boolean;
  maxZoom: number;
  view?: Box;
  focus?: Box & { key: string };
  onTap?: (x: number, y: number, px: number) => void;
  onView?: (v: { x: number; y: number; w: number; cssW: number }) => void;
  onHandle: (h: GlHandle | null) => void;
  onPainted?: () => void;
  /** The country's outline on our canvas, and who plays pictures inside it (`frames.ts`). */
  nation?: string;
  onFrames?: (f: Frames | null) => void;
}) {
  const map = useRef<MaplibreMap | null>(null);
  const built = useRef<GeoOut | null>(null);
  const ticket = useRef(0);
  const terrainOn = useRef(false);
  const url = useRef<string | null>(null);
  const want = useRef(picture);
  const wantVec = useRef(vec);
  const EMPTY_VEC: SvgGeo = {
    fills: { type: "FeatureCollection", features: [] },
    hatch: { type: "FeatureCollection", features: [] },
    lines: { type: "FeatureCollection", features: [] },
    dots: { type: "FeatureCollection", features: [] },
    labels: { type: "FeatureCollection", features: [] },
  };
  const putVec = (g: SvgGeo | null | undefined) => {
    const m = map.current;
    if (!m) return;
    try {
      paintSvgGeo(m, g ?? EMPTY_VEC);
      if (g && m.getLayer("usmap"))
        m.setLayoutProperty("usmap", "visibility", "none");
    } catch {
      /* the style is still loading: the ready handler paints it */
    }
  };
  const cb = useRef({
    onTap,
    onView,
    live,
    view,
    onHandle,
    onPainted,
    onFrames,
    relief: !!relief,
    tilt: !!tilt,
    native: geo !== undefined,
  });
  useEffect(() => {
    cb.current = {
      onTap,
      onView,
      live,
      view,
      onHandle,
      onPainted,
      onFrames,
      relief: !!relief,
      tilt: !!tilt,
      native: geo !== undefined,
    };
  });

  const paint = () => {
    const m = map.current;
    if (!m || !built.current) return;
    try {
      paintGeo(m, built.current);
      cb.current.onPainted?.();
    } catch {
      // The style is mid-swap: paint again as soon as it reports in.
      m.once("styledata", () => paint());
    }
  };
  // Relief only where it can be seen, and only when asked for.
  const lift = () => {
    const m = map.current;
    if (!m) return;
    const want = cb.current.relief && m.getZoom() >= RELIEF_FROM;
    if (want === terrainOn.current) return;
    try {
      m.setTerrain(want ? { source: TERRAIN_SOURCE, exaggeration: 1.5 } : null);
      terrainOn.current = want;
    } catch {
      /* the style is still loading */
    }
  };

  useEffect(() => {
    if (geo === undefined) return;
    const mine = ++ticket.current;
    void geoJson(geo ?? {}).then((out) => {
      if (mine !== ticket.current) return;
      built.current = out;
      paint();
    });
    // paint reads refs only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [geo]);

  useEffect(lift, [relief]);
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    lock(m, cb.current.live, !!tilt);
    m.easeTo({
      pitch: tilt ? TILT : 0,
      ...(tilt ? {} : { bearing: 0 }),
      duration: 700,
    });
  }, [tilt]);

  const put = async (p: Warped) => {
    const m = map.current;
    if (!m) return;
    const next = await warpedUrl(p);
    if (!next || map.current !== m) return;
    const old = url.current;
    url.current = next;
    const src = m.getSource("usmap") as ImageSource | undefined;
    if (src) src.updateImage({ url: next, coordinates: p.coordinates });
    else {
      m.addSource("usmap", {
        type: "image",
        url: next,
        coordinates: p.coordinates,
      });
      m.addLayer({
        id: "usmap",
        type: "raster",
        source: "usmap",
        paint: {
          "raster-opacity": 0.96,
          "raster-resampling": "linear",
          "raster-fade-duration": 0,
        },
      });
    }
    if (old) setTimeout(() => URL.revokeObjectURL(old), 3000);
  };

  useEffect(() => {
    want.current = picture;
    if (picture && map.current) {
      if (map.current.getLayer("usmap"))
        map.current.setLayoutProperty("usmap", "visibility", "visible");
      void put(picture);
    }
  }, [picture]);

  useEffect(() => {
    wantVec.current = vec;
    if (map.current && (vec || map.current.getSource("sswx-n-fills")))
      putVec(vec);
    // putVec reads refs only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vec]);

  useEffect(() => {
    if (map.current) lock(map.current, live, cb.current.tilt);
  }, [live]);

  useEffect(() => {
    const m = map.current;
    if (m && focus) fitBox(m, focus, 700);
    // Only a new key moves the map.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus?.key]);

  useEffect(() => {
    const c = cb;
    return () => {
      c.current.onHandle(null);
      c.current.onFrames?.(null);
    };
  }, []);

  const ready = (r: ReadyMap) => {
    const m = r.map as unknown as MaplibreMap;
    map.current = m;
    const home = () => {
      const v = cb.current.view;
      if (v) fitBox(m, v, 0);
      else m.fitBounds(CONUS, { duration: 0, padding: 4 });
    };
    home();
    // Vectors stay sharp, so a native map may go well past where a picture turns soft.
    m.setMaxZoom(
      cb.current.native
        ? Math.min(11.5, 4.4 + Math.log2(Math.max(1, maxZoom)))
        : Math.min(8, 3.4 + Math.log2(Math.max(1, maxZoom))),
    );
    lock(m, cb.current.live, cb.current.tilt);
    m.on("zoomend", lift);
    m.on("click", (e) => {
      const f = cb.current.onTap;
      if (!f) return;
      const at = project(e.lngLat.lng, e.lngLat.lat);
      const a = m.unproject([e.point.x, e.point.y]);
      const b = m.unproject([e.point.x + 10, e.point.y]);
      const pa = project(a.lng, a.lat);
      const pb = project(b.lng, b.lat);
      f(at.x, at.y, Math.hypot(pb.x - pa.x, pb.y - pa.y) / 10);
    });
    const report = () => {
      const f = cb.current.onView;
      if (!f) return;
      const box = m.getContainer();
      const w0 = box.clientWidth;
      const mid = box.clientHeight / 2;
      const l = m.unproject([0, mid]);
      const r = m.unproject([w0, mid]);
      const pl = project(l.lng, l.lat);
      const pr = project(r.lng, r.lat);
      const c = m.getCenter();
      const pc = project(c.lng, c.lat);
      const w = Math.hypot(pr.x - pl.x, pr.y - pl.y);
      f({ x: pc.x - w / 2, y: pc.y - (w * MAP_H) / MAP_W / 2, w, cssW: w0 });
    };
    m.on("moveend", report);
    report();
    cb.current.onHandle({
      shot: () => mapShot(m),
      zoomIn: () => m.zoomIn(),
      zoomOut: () => m.zoomOut(),
      reset: home,
    });
    // Before the page's own shapes, so its dots and labels sit over the pictures.
    if (nation && cb.current.onFrames)
      cb.current.onFrames(addFrames(m, nation));
    if (wantVec.current) putVec(wantVec.current);
    else if (want.current) void put(want.current);
    m.on("styleimagemissing", (e: { id: string }) => {
      if (e.id.startsWith("sswx-l:")) labelMissing(m, e.id);
    });
    m.on("styledata", () => {
      try {
        ensureHatch(m);
      } catch {
        /* mid-swap */
      }
    });
    paint();
    lift();
    if (cb.current.tilt) m.jumpTo({ pitch: TILT });
  };

  return (
    <WeatherMap
      center={[-96, 38.5]}
      zoom={3.4}
      label={label}
      className="h-full w-full"
      style={style}
      page="usmap"
      prefer="maplibre"
      view={{ terrain: false }}
      actions={false}
      onReady={ready}
    />
  );
}
