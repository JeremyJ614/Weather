"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Map as MapLibreMap } from "maplibre-gl";
import { MapCanvas, type CameraMode } from "@/features/replay/map/MapCanvas";
import type { SkyGrade } from "@/features/replay/map/sky";
import {
  LAYER_TOGGLES,
  defaultLayers,
  type LayerId,
} from "@/features/replay/map/layerToggles";
import type { BaseStyleId } from "@/features/replay/map/styles";
import { readMapConfig } from "@/features/map/config";
import { Switcher } from "@/features/replay/map/Switcher";
import { activeAt, type Replayable } from "@/features/replay/map/replayable";
import { insideSpans } from "@/features/replay/map/warnings";
import { LiveClock } from "@/features/replay/timeline/Clock";
import { LiveScrubBar } from "@/features/replay/timeline/ScrubBar";
import { momentsOf, spansOf } from "@/features/replay/timeline/moments";
import type { Moment } from "@/features/replay/timeline/snap";
import { SPEEDS, useClock } from "@/features/replay/map/useClock";
import { useMeasuredHeight } from "@/features/replay/map/useMeasuredHeight";
import { InfoCards } from "@/features/replay/map/cards/InfoCards";
import { Legend } from "@/features/replay/map/Legend";
import { SurveyPanel } from "@/features/replay/map/cards/SurveyPanel";
import { RadarPanel, readsSite } from "@/features/replay/radar/RadarPanel";
import { useRadar } from "@/features/replay/radar/useRadar";
import { readingAt } from "@/features/replay/core/timezone";
import type { Colors } from "@/lib/colors/pick";
import type { ReplayEntry } from "./entries";
import { nightsOf, runsOverDays } from "./nights";
import { PAL, applyPalette } from "./palette";
import "./replay.css";

/** What each speed means, for the button's tooltip. */
const SPEED_NOTE: Record<number, string> = {
  1: "real time",
  10: "1 min in 6 s",
  60: "1 hour a minute",
  750: "the whole day in about a minute",
};

/** 76° puts a real horizon on screen, so the graded sky shows. */
const PRESET_3D = { pitch: 76, bearing: -24 };

const SKY_LABEL: Record<SkyGrade["phase"], string> = {
  day: "Daylight",
  golden: "Golden hour",
  civil: "Dusk",
  nautical: "Blue hour",
  astronomical: "Late twilight",
  night: "Night",
};

const CAMERAS: { id: CameraMode; label: string }[] = [
  { id: "storm", label: "Storm camera" },
  { id: "follow", label: "Follow" },
  { id: "chase", label: "3D chase cam" },
  { id: "fit", label: "Whole day" },
  { id: "free", label: "Free" },
];

type Props = {
  replay: Replayable | null;
  loading: boolean;
  /** 0–1 while a chase is prepared; null while a day downloads. */
  progress: number | null;
  error: string | null;
  /** Shown with the error: loads the day again. */
  onRetry?: () => void;
  /** A line under the title while extra layers are still arriving. */
  note?: string | null;
  entries: ReplayEntry[];
  onPick: (e: ReplayEntry) => void;
  onBack: () => void;
  backLabel: string;
  /** Admin color overrides (Map & data colors). */
  colors: Colors;
  /** Where the camera starts: the storm camera for archive days, Follow for a chase. */
  startCamera?: CameraMode;
};

/**
 * The replay screen (ported from the Log repo's map page): the day on a MapLibre map with
 * GPU funnels, a synchronized clock at seven speeds, the scrub bar with tornado and warning
 * lanes, live tornado cards, NWS survey reports, optional archived radar and a 3D camera.
 */
export function Replay({
  replay: current,
  loading,
  progress,
  error,
  onRetry,
  note,
  entries,
  onPick,
  onBack,
  backLabel,
  colors,
  startCamera = "follow",
}: Props) {
  // Paint colors are read when the map builds its layers, so set them first.
  useState(() => applyPalette(colors));
  // Archive days open on the overhead storm camera; a chase follows the car. Either way
  // a hand on the map frees the camera (onTakeover).
  const [camera, setCamera] = useState<CameraMode>(startCamera);
  // The owner sets the replay basemap (Admin → Maps → Storm Replay maps, fix list 9).
  const [base] = useState<BaseStyleId>(
    () =>
      (typeof document === "undefined"
        ? undefined
        : readMapConfig().settings.replay) ?? "dark",
  );
  const [pitch, setPitch] = useState(0);
  const [bearing, setBearing] = useState(0);
  const [sky, setSky] = useState<SkyGrade | null>(null);
  const [visible, setVisible] = useState(defaultLayers);
  const [panel, setPanel] = useState<
    "none" | "layers" | "view" | "radar" | "legend"
  >("none");
  const [moment, setMoment] = useState<Moment | null>(null);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [tilesFailed, setTilesFailed] = useState(false);
  const [report, setReport] = useState<number | null>(null);

  // The map itself, for the radar's "near the middle of the map" when no tornado is up.
  const mapHandle = useRef<MapLibreMap | null>(null);

  const [hudRef, hudH] = useMeasuredHeight(210);
  const [cardsRef, cardsH] = useMeasuredHeight(0);
  const [toolRowRef, toolRowH] = useMeasuredHeight(56);

  const window_ = current?.window ?? [0, 1];
  // A chase over several days: the date is shown, and playback leaps the nights unless a
  // tornado is on the ground.
  const skips = useMemo(() => (current ? nightsOf(current) : []), [current]);
  const clock = useClock(window_ as [number, number], undefined, skips);
  const dated = !!current && runsOverDays(current);

  const toggleClock = clock.toggle;
  // Esc leaves the replay; space plays and pauses.
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t?.closest("input, textarea, select, [role=listbox]")) return;
      if (e.key === "Escape" && !switcherOpen) onBack();
      if (e.key === " ") {
        e.preventDefault();
        toggleClock();
      }
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [onBack, switcherOpen, toggleClock]);

  // Radar stays empty and silent until someone presses the button; then it follows the
  // replay's clock, reading the national mosaic or one radar's own scans (velocity,
  // storm-relative velocity, correlation).
  const radar = useRadar({
    replay: current,
    at: clock.at,
    playing: clock.playing,
    mapRef: mapHandle,
  });

  const moments = useMemo(() => {
    if (!current) return [];
    const all = momentsOf({
      ...current,
      approaches: [],
      crossings: [],
      totalMetres: 0,
      trackPoints: 0,
      strongest: "",
      signature: current.id,
      trackWindow: current.window,
    });
    const first = current.intercept;
    return first
      ? [
          ...all,
          {
            at: first.t,
            kind: "sight" as const,
            ef: first.ef,
            label: "First sight of the tornado",
          },
        ].sort((x, y) => x.at - y.at)
      : all;
  }, [current]);
  const spans = useMemo(
    () => (current ? spansOf({ tornadoes: current.tornadoes } as never) : []),
    [current],
  );

  // Only the stretches the chaser was inside a warning: the lead-time question.
  const warningSpans = useMemo(() => {
    if (!current?.track || current.warnings.length === 0) return [];
    return insideSpans(current.track, current.warnings, current.window).map(
      (s) => ({ from: s.from, to: s.to, kind: s.kind, label: s.label }),
    );
  }, [current]);

  const hiddenCount = (Object.keys(visible) as LayerId[]).filter(
    (k) => !visible[k],
  ).length;

  const here = useMemo(() => {
    const p = current?.track?.positionAt(clock.at);
    if (p) return { lat: p.lat, lon: p.lon };
    const t = current?.tornadoes[0];
    return t
      ? { lat: t.coords[0][1], lon: t.coords[0][0] }
      : { lat: 38.5, lon: -97.5 };
  }, [current, clock.at]);

  // Read once a minute of replay time: offsets only change on the hour.
  const zoneMinute = current ? Math.floor((current.T0 + clock.at) / 60) : 0;
  const zoneNow = useMemo(
    () =>
      current
        ? readingAt(
            here.lat,
            here.lon,
            current.tz,
            new Date(zoneMinute * 60_000),
          ).zone
        : "UTC",
    [current, here.lat, here.lon, zoneMinute],
  );

  const live = useMemo(
    () => (current ? activeAt(current, clock.at) : []),
    [current, clock.at],
  );

  const toggle = (p: typeof panel) => setPanel((v) => (v === p ? "none" : p));

  return (
    <div
      className="rp"
      style={
        {
          "--w-severe": PAL.warn.severe,
          "--w-tornado": PAL.warn.tornado,
          "--w-emergency": PAL.warn.emergency,
          "--w-hail": PAL.hail.mid,
          "--hud-h": `${hudH}px`,
          "--cards-h": `${cardsH}px`,
          "--toolrow-h": `${toolRowH}px`,
        } as React.CSSProperties
      }
    >
      <MapCanvas
        replay={current}
        now={clock.now}
        baseStyle={base}
        camera={camera}
        onTakeover={() => setCamera("free")}
        pitch={pitch}
        bearing={bearing}
        onTilesFailed={() => setTilesFailed(true)}
        onCamera={(v) => {
          setPitch(v.pitch);
          setBearing(v.bearing);
        }}
        onSky={setSky}
        onRadar={radar.attach}
        radarZoom={
          radar.state.loadedAt === null
            ? null
            : readsSite(radar.state)
              ? 9.8
              : 9.2
        }
        onReady={(m) => {
          mapHandle.current = m;
        }}
        visible={visible}
      />

      {loading && (
        <div className="map-loading">
          <span>
            {progress === null
              ? "Loading the day…"
              : `Preparing ${Math.round(progress * 100)}%`}
          </span>
        </div>
      )}
      {error && (
        <div className="map-error" role="alert">
          {error}
          {onRetry && (
            <button type="button" className="map-retry" onClick={onRetry}>
              Try again
            </button>
          )}
        </div>
      )}

      <div className="map-topleft">
        <div className="rp-row">
          <button
            type="button"
            className="rp-back"
            onClick={onBack}
            aria-label={backLabel}
          >
            <span aria-hidden="true">‹</span> {backLabel}
          </button>
          <button
            type="button"
            className="map-switch"
            onClick={() => setSwitcherOpen((v) => !v)}
            aria-expanded={switcherOpen}
          >
            <span className="map-switch-title">
              {current?.title ?? "Choose a day"}
            </span>
            <span className="map-switch-sub">{current?.subtitle ?? ""}</span>
          </button>
        </div>

        {switcherOpen && (
          <Switcher
            entries={entries}
            currentId={current?.id ?? null}
            onPick={(e) => {
              setSwitcherOpen(false);
              onPick(e);
            }}
            onClose={() => setSwitcherOpen(false)}
          />
        )}

        {current?.provenance && (
          <p className="map-provenance">Paths: {current.provenance}</p>
        )}
        {note && <p className="map-provenance">{note}</p>}
        {tilesFailed && (
          <p className="map-provenance">
            Basemap unavailable. The paths and the clock are unaffected.
          </p>
        )}
      </div>

      <div className="map-tools">
        <div className="map-toolhead" ref={toolRowRef}>
          <div
            className="map-tool-group"
            role="group"
            aria-label="Map controls"
          >
            <button
              type="button"
              data-on={panel === "view" ? "" : undefined}
              aria-expanded={panel === "view"}
              onClick={() => toggle("view")}
            >
              View
            </button>
            <button
              type="button"
              data-on={panel === "layers" ? "" : undefined}
              aria-expanded={panel === "layers"}
              onClick={() => toggle("layers")}
            >
              Layers
              {hiddenCount > 0 && (
                <span className="map-badge">{hiddenCount}</span>
              )}
            </button>
            <button
              type="button"
              data-on={panel === "radar" ? "" : undefined}
              aria-expanded={panel === "radar"}
              onClick={() => toggle("radar")}
            >
              Radar
              {radar.state.loadedAt !== null && (
                <span className="map-badge map-badge-dot" aria-hidden="true" />
              )}
            </button>
            <button
              type="button"
              data-on={panel === "legend" ? "" : undefined}
              aria-expanded={panel === "legend"}
              onClick={() => toggle("legend")}
            >
              Legend
            </button>
          </div>
          {sky && (
            <p className="map-sky" aria-live="polite">
              {SKY_LABEL[sky.phase]} · sun {sky.altitude >= 0 ? "+" : ""}
              {Math.round(sky.altitude)}°
            </p>
          )}
        </div>

        {panel === "view" && (
          <div className="map-panel">
            <h3>Camera</h3>
            <div className="map-chips" role="group" aria-label="Camera">
              {CAMERAS.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  data-on={camera === c.id ? "" : undefined}
                  aria-pressed={camera === c.id}
                  onClick={() => setCamera(c.id)}
                >
                  {c.label}
                </button>
              ))}
            </div>
            {camera === "chase" && (
              <p className="map-hint">
                Rides low behind{" "}
                {current?.track ? "your car" : "the strongest tornado"}, facing
                the way it is moving.
              </p>
            )}
            {camera === "storm" && (
              <p className="map-hint">
                Looks down on the tornadoes on the ground and keeps them in
                frame as the day plays.
              </p>
            )}
            <p className="map-hint">
              Drag, pinch, twist or tilt the map at any time to take the camera;
              it stays where you leave it, in 3D too.
            </p>

            <h3>3D</h3>
            <div className="map-chips" role="group" aria-label="3D">
              <button
                type="button"
                onClick={() => {
                  if (camera === "chase") setCamera("follow");
                  setPitch(0);
                  setBearing(0);
                }}
              >
                Level
              </button>
              <button
                type="button"
                onClick={() => {
                  // 3D is a free camera: tilted, and yours to move.
                  setCamera("free");
                  setPitch(PRESET_3D.pitch);
                  setBearing(PRESET_3D.bearing);
                }}
              >
                3D view
              </button>
            </div>
            <p className="map-hint">
              Drag with two fingers to tilt, twist to rotate. Tilt{" "}
              {Math.round(pitch)}°, rotate {Math.round(bearing)}°.
            </p>
          </div>
        )}

        {panel === "radar" && (
          <RadarPanel
            state={radar.state}
            at={current ? current.T0 + clock.at : 0}
            zone={zoneNow}
            focus={radar.focus}
            motion={radar.motion}
            onFetch={() => void radar.fetch()}
            onClear={radar.clear}
            onOpacity={radar.setOpacity}
            onProduct={radar.setProduct}
            onSource={radar.setSource}
            onSite={radar.setSite}
            onFollow={radar.setFollow}
            onSmooth={radar.setSmooth}
          />
        )}

        {panel === "legend" && (
          <div className="map-panel">
            <h3>Legend</h3>
            <Legend chase={!!current?.track} />
          </div>
        )}

        {panel === "layers" && (
          <div className="map-panel">
            <h3>Layers</h3>
            <ul className="map-layers">
              {LAYER_TOGGLES.filter(
                (t) =>
                  (t.id !== "track" && t.id !== "proximity") || current?.track,
              ).map((t) => (
                <li key={t.id}>
                  <button
                    type="button"
                    aria-pressed={visible[t.id]}
                    data-on={visible[t.id] ? "" : undefined}
                    onClick={() =>
                      setVisible((v) => ({ ...v, [t.id]: !v[t.id] }))
                    }
                  >
                    <span className="map-layer-tick" aria-hidden="true" />
                    <span>
                      <span className="map-layer-name">{t.label}</span>
                      <span className="map-layer-blurb">{t.blurb}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            {hiddenCount > 0 && (
              <button
                type="button"
                className="map-layers-all"
                onClick={() => setVisible(defaultLayers())}
              >
                Turn everything back on
              </button>
            )}
          </div>
        )}
      </div>

      <InfoCards
        onJump={clock.seek}
        hostRef={cardsRef}
        replay={current}
        at={clock.at}
        openReport={report}
        onOpenReport={setReport}
      />

      <SurveyPanel
        replay={current}
        index={report}
        onClose={() => setReport(null)}
      />

      {current && clock.jumped !== null && (
        <p key={clock.jumped} className="rp-jump" role="status">
          Overnight stop skipped · now{" "}
          {new Date((current.T0 + clock.jumped) * 1000).toLocaleString(
            "en-US",
            {
              timeZone: current.tz,
              weekday: "long",
              hour: "numeric",
              minute: "2-digit",
            },
          )}
        </p>
      )}

      {current && (
        <div className="map-hud" ref={hudRef}>
          <div className="map-hud-top">
            <LiveClock
              T0={current.T0}
              now={clock.now}
              since={current.window[0]}
              lat={here.lat}
              lon={here.lon}
              declaredZone={current.tz}
              speed={clock.speed}
              paused={!clock.playing}
              dated={dated}
            />
            <div className="map-hud-now">
              {moment && <span className="map-hud-moment">{moment.label}</span>}
              <span className="map-hud-count">
                {current.tornadoes.length}{" "}
                {current.tornadoes.length === 1 ? "tornado" : "tornadoes"}
                {live.length > 0 ? ` · ${live.length} on the ground` : ""}
              </span>
            </div>
          </div>

          <LiveScrubBar
            window={current.window}
            now={clock.now}
            onScrub={clock.seek}
            tornadoes={spans}
            moments={moments}
            warnings={warningSpans}
            snapping
            onMoment={setMoment}
          />

          <div className="map-hud-controls">
            <button
              type="button"
              className="map-btn"
              onClick={clock.toggle}
              aria-label={clock.playing ? "Pause" : "Play"}
            >
              {clock.playing ? "❚❚" : "▶"}
            </button>
            <button
              type="button"
              className="map-btn map-btn-small"
              onClick={clock.restart}
              aria-label="Back to the start"
            >
              ↺
            </button>
            <div
              className="map-speeds"
              role="group"
              aria-label="Playback speed"
            >
              {SPEEDS.map((s) => (
                <button
                  key={s}
                  type="button"
                  data-on={clock.speed === s ? "" : undefined}
                  aria-pressed={clock.speed === s}
                  onClick={() => clock.setSpeed(s)}
                  title={SPEED_NOTE[s]}
                >
                  {s}×
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
