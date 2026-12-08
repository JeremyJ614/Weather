"use client";

import { useEffect, useRef } from "react";
import type { ImageSource, Map as MaplibreMap } from "maplibre-gl";
import { WeatherMap, type ReadyMap } from "@/features/map/WeatherMap";
import { mapShot } from "@/features/map/snapshot";
import type { StyleId } from "@/features/map/styles/types";
import { warpedUrl, type Warped } from "@/lib/map/albersWarp";
import { MAP_H, MAP_W, project, unproject } from "@/lib/map/usAlbers";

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
function lock(m: MaplibreMap, on: boolean) {
  for (const h of [
    m.dragPan,
    m.scrollZoom,
    m.touchZoomRotate,
    m.doubleClickZoom,
  ])
    if (on) h.enable();
    else h.disable();
  m.dragRotate.disable();
  m.touchZoomRotate.disableRotation();
  m.touchPitch.disable();
}

/**
 * The national maps (`UsMap`) on a real basemap. The page's own drawing is resampled onto the
 * map's projection by `UsMap` (`picture`) and laid over any of the Admin → Maps basemaps; taps,
 * view and focus come back in the page's Albers canvas units, so its code does not change.
 */
export default function UsGl({
  style,
  label,
  picture,
  live,
  maxZoom,
  view,
  focus,
  onTap,
  onView,
  onHandle,
}: {
  style: StyleId;
  page: string;
  label: string;
  picture: Warped | null;
  live: boolean;
  maxZoom: number;
  view?: Box;
  focus?: Box & { key: string };
  onTap?: (x: number, y: number, px: number) => void;
  onView?: (v: { x: number; y: number; w: number; cssW: number }) => void;
  onHandle: (h: GlHandle | null) => void;
}) {
  const map = useRef<MaplibreMap | null>(null);
  const url = useRef<string | null>(null);
  const want = useRef(picture);
  const cb = useRef({ onTap, onView, live, view, onHandle });
  useEffect(() => {
    cb.current = { onTap, onView, live, view, onHandle };
  });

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
    if (picture && map.current) void put(picture);
  }, [picture]);

  useEffect(() => {
    if (map.current) lock(map.current, live);
  }, [live]);

  useEffect(() => {
    const m = map.current;
    if (m && focus) fitBox(m, focus, 700);
    // Only a new key moves the map.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus?.key]);

  useEffect(() => {
    const c = cb;
    return () => c.current.onHandle(null);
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
    m.setMaxZoom(Math.min(8, 3.4 + Math.log2(Math.max(1, maxZoom))));
    lock(m, cb.current.live);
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
    if (want.current) void put(want.current);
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
