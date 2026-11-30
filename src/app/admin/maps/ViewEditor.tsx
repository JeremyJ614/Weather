"use client";

import { useRef, useState, useTransition } from "react";
import dynamic from "next/dynamic";
import { Button } from "@/components/ui/Button";
import {
  MAP_PAGES,
  styleFor,
  type MapCamera,
  type MapSettings,
  type MapView,
} from "@/lib/map/settings";
import { STYLE_META } from "@/features/map/styles/types";
import { savePageView } from "./actions";

const WeatherMap = dynamic(
  () => import("@/features/map/WeatherMap").then((m) => m.WeatherMap),
  { ssr: false },
);

type Cam = {
  getCenter(): { lng: number; lat: number };
  getZoom(): number;
  getPitch(): number;
  getBearing(): number;
  easeTo(o: object): void;
  on(e: string, f: () => void): void;
};

const select =
  "min-h-10 w-full rounded-xl border border-line bg-bg px-3 text-sm text-text";
const r = (n: number, d = 2) => Math.round(n * 10 ** d) / 10 ** d;

/**
 * Admin → Maps → Page views: pick a page, see its map, move it, and save how it opens (3D
 * terrain, Globe View, and the tilt, turn, zoom and center for each).
 */
export function ViewEditor({ settings }: { settings: MapSettings }) {
  const [page, setPage] = useState(MAP_PAGES[0].id);
  const [views, setViews] = useState<Record<string, MapView>>(
    settings.views ?? {},
  );
  const saved = views[page] ?? {};
  const [draft, setDraft] = useState<MapView>(saved);
  const [cam, setCam] = useState<MapCamera | null>(null);
  const [msg, setMsg] = useState<{ ok?: string; error?: string } | null>(null);
  const [pending, start] = useTransition();
  const live = useRef<Cam | null>(null);
  const meta = MAP_PAGES.find((p) => p.id === page)!;
  const style = styleFor(settings, page);
  const globe = !!draft.globe;

  const choose = (id: string) => {
    setPage(id);
    setDraft(views[id] ?? {});
    setCam(null);
    setMsg(null);
  };
  const read = () => {
    const m = live.current;
    if (!m) return;
    const c = m.getCenter();
    setCam({
      center: [r(c.lng, 4), r(c.lat, 4)],
      zoom: r(m.getZoom()),
      pitch: Math.round(m.getPitch()),
      bearing: Math.round(m.getBearing()),
    });
  };
  const nudge = (o: { pitch?: number; bearing?: number; zoom?: number }) => {
    const m = live.current;
    if (!m) return;
    m.easeTo({
      pitch: Math.max(0, Math.min(80, m.getPitch() + (o.pitch ?? 0))),
      bearing: o.bearing === 0 ? 0 : m.getBearing() + (o.bearing ?? 0),
      zoom: m.getZoom() + (o.zoom ?? 0),
      duration: 500,
    });
  };
  const save = (view: MapView | null) =>
    start(async () => {
      const res = await savePageView(page, view);
      setMsg(res);
      if (res?.ok) {
        const next = { ...views };
        if (view) next[page] = view;
        else delete next[page];
        setViews(next);
        setDraft(view ?? {});
      }
    });
  const saveHere = () => {
    if (!cam) return;
    save({ ...draft, [globe ? "globeCamera" : "camera"]: cam });
  };

  return (
    <section className="panel grid gap-3 p-4">
      <h2 className="text-lg font-semibold text-accent">Page views</h2>
      <p className="text-xs text-muted">
        Pick a page, move its map until it looks right (drag to move, right drag
        or two fingers to tilt and turn, or use the buttons), then save. Map
        view and Globe View each keep their own tilt and view.
      </p>
      <label className="grid gap-1 text-sm">
        <span className="text-muted">Page</span>
        <select
          value={page}
          onChange={(e) => choose(e.target.value)}
          className={select}
        >
          {MAP_PAGES.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
              {views[p.id] ? " · saved view" : ""}
            </option>
          ))}
        </select>
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className="grid gap-1 text-sm">
          <span className="text-muted">View</span>
          <select
            value={globe ? "globe" : "map"}
            onChange={(e) =>
              setDraft({ ...draft, globe: e.target.value === "globe" })
            }
            className={select}
          >
            <option value="map">Map view</option>
            <option value="globe">Globe View</option>
          </select>
        </label>
        <label className="grid gap-1 text-sm">
          <span className="text-muted">3D terrain</span>
          <select
            value={
              draft.terrain === undefined
                ? "auto"
                : draft.terrain
                  ? "on"
                  : "off"
            }
            onChange={(e) =>
              setDraft({
                ...draft,
                terrain:
                  e.target.value === "auto"
                    ? undefined
                    : e.target.value === "on",
              })
            }
            className={select}
          >
            <option value="auto">
              Map&apos;s own ({STYLE_META[style].terrain ? "on" : "off"})
            </option>
            <option value="on">On</option>
            <option value="off">Off</option>
          </select>
        </label>
      </div>
      <p className="text-xs text-muted">
        Map: {STYLE_META[style].label} (change it in the Maps tab).
      </p>
      <WeatherMap
        key={`${page}|${globe}|${draft.terrain}`}
        center={meta.at[0]}
        zoom={meta.at[1]}
        label={`${meta.label} map view`}
        className="h-80 sm:h-96"
        style={style}
        page={page}
        view={draft}
        actions={false}
        onReady={({ map }) => {
          live.current = map as unknown as Cam;
          live.current.on("moveend", read);
          read();
        }}
      />
      {cam && (
        <p className="text-xs text-muted tabular-nums">
          Center {cam.center[1]}, {cam.center[0]} · Zoom {cam.zoom} · Tilt{" "}
          {cam.pitch}° · Turn {cam.bearing}°
        </p>
      )}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Button type="button" onClick={() => nudge({ pitch: 10 })}>
          Tilt more
        </Button>
        <Button type="button" onClick={() => nudge({ pitch: -10 })}>
          Tilt less
        </Button>
        <Button type="button" onClick={() => nudge({ bearing: -15 })}>
          Turn left
        </Button>
        <Button type="button" onClick={() => nudge({ bearing: 15 })}>
          Turn right
        </Button>
        <Button type="button" onClick={() => nudge({ bearing: 0 })}>
          North up
        </Button>
        <Button type="button" onClick={() => nudge({ zoom: 0.5 })}>
          Zoom in
        </Button>
        <Button type="button" onClick={() => nudge({ zoom: -0.5 })}>
          Zoom out
        </Button>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <Button
          type="button"
          variant="primary"
          disabled={pending || !cam}
          onClick={saveHere}
        >
          {pending ? "Saving…" : `Save this ${globe ? "Globe View" : "view"}`}
        </Button>
        <Button
          type="button"
          disabled={pending || !views[page]}
          onClick={() => save(null)}
        >
          Clear saved view
        </Button>
      </div>
      <p className="text-xs text-muted">
        Saving also saves the View and 3D terrain choices above. Pages that
        follow your location or a storm still start here, then move.
      </p>
      {msg?.ok && <p className="text-sm text-accent">{msg.ok}</p>}
      {msg?.error && <p className="text-sm text-red-400">{msg.error}</p>}
    </section>
  );
}
