"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import type { ReadyMap } from "@/features/map/WeatherMap";
import s from "./Ar.module.css";

const WeatherMap = dynamic(
  () => import("@/features/map/WeatherMap").then((m) => m.WeatherMap),
  { ssr: false },
);

export type Cell = {
  id: string;
  lat: number;
  lon: number;
  km: number;
  brg: number;
  drct: number;
  mph: number;
  dbz: number;
  topKft: number;
  meso: boolean;
  tvs: boolean;
  posh: number;
  hailIn: number;
  warn?: { event: string; color: string };
};

const COMPASS = [
  "N",
  "NNE",
  "NE",
  "ENE",
  "E",
  "ESE",
  "SE",
  "SSE",
  "S",
  "SSW",
  "SW",
  "WSW",
  "W",
  "WNW",
  "NW",
  "NNW",
];
const compass = (d: number) =>
  COMPASS[Math.round((((d % 360) + 360) % 360) / 22.5) % 16];
const wrap = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180;
const R_EFF = 6371e3 * (4 / 3);
// Portrait phone camera field of view (degrees), refined from the camera when it says.
const HFOV = 50;
const VFOV = 66;

function dbzColor(z: number) {
  if (z >= 65) return "#ff4fd8";
  if (z >= 55) return "#ff3b30";
  if (z >= 45) return "#ff9a1f";
  if (z >= 35) return "#ffe14d";
  if (z >= 25) return "#33d17a";
  return "#4cc9f0";
}
function kind(c: Cell) {
  if (c.tvs) return "TORNADO SIGNATURE";
  if (c.meso) return "ROTATING STORM";
  if (c.dbz >= 55 || c.posh >= 50) return "SEVERE STORM";
  return c.dbz >= 40 ? "THUNDERSTORM" : "SHOWER";
}

type Phase = "intro" | "running" | "map";

/**
 * AR Storm View (docs/13 §19): the camera with every storm within 150 km drawn where it stands:
 * a column from the horizon to its top, colored by intensity, with distance, motion, tops, hail,
 * rotation and any warning it sits in. Compass and tilt from the phone's sensors.
 */
export function ArView() {
  const [phase, setPhase] = useState<Phase>("intro");
  const [msg, setMsg] = useState("");
  const [cells, setCells] = useState<Cell[] | null>(null);
  const [pos, setPos] = useState<{ lat: number; lon: number } | null>(null);
  const [poorCompass, setPoorCompass] = useState(false);
  const [updated, setUpdated] = useState<string | null>(null);
  const video = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const sensor = useRef({ heading: 0, have: false, pitch: 0, roll: 0, raw: 0 });
  const cellsRef = useRef<Cell[]>([]);
  useEffect(() => {
    cellsRef.current = cells ?? [];
  }, [cells]);

  // Where you are (a 0.05° grid point, so nearby phones share the server's cached answer).
  useEffect(() => {
    if (phase === "intro" || !("geolocation" in navigator)) return;
    const id = navigator.geolocation.watchPosition(
      (p) =>
        setPos({
          lat: Math.round(p.coords.latitude * 20) / 20,
          lon: Math.round(p.coords.longitude * 20) / 20,
        }),
      () =>
        setMsg(
          "Location is off, so storms can't be placed. Turn on location for this site and try again.",
        ),
      { enableHighAccuracy: true, maximumAge: 30_000, timeout: 20_000 },
    );
    return () => navigator.geolocation.clearWatch(id);
  }, [phase]);

  // Storm cells every two minutes while the page is open.
  useEffect(() => {
    if (!pos) return;
    let live = true;
    const pull = () => {
      if (document.hidden) return;
      fetch(`/api/ar/cells?lat=${pos.lat}&lon=${pos.lon}`)
        .then((r) => (r.ok ? r.json() : Promise.reject()))
        .then((d: { at: string; cells: Cell[] }) => {
          if (!live) return;
          setCells(d.cells);
          setUpdated(d.at);
        })
        .catch(
          () =>
            live &&
            setMsg("Storm data isn't answering right now. It will try again."),
        );
    };
    pull();
    const t = setInterval(pull, 120_000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [pos]);

  const stopCamera = () => {
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
  };
  const startCamera = useCallback(async () => {
    const st = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: "environment" } },
      audio: false,
    });
    stream.current = st;
    if (video.current) {
      video.current.srcObject = st;
      await video.current.play().catch(() => {});
    }
  }, []);

  const start = async () => {
    setMsg("");
    // iPhone asks for motion access on a tap.
    const DOE = (
      window as unknown as {
        DeviceOrientationEvent?: { requestPermission?: () => Promise<string> };
      }
    ).DeviceOrientationEvent;
    if (DOE?.requestPermission) {
      const ok = await DOE.requestPermission().catch(() => "denied");
      if (ok !== "granted") {
        setMsg(
          "Motion and compass access was turned down, so the view can't follow your phone. Here's the map instead.",
        );
        return setPhase("map");
      }
    }
    if (!("DeviceOrientationEvent" in window)) {
      setMsg("This device has no compass, so here's the map view.");
      return setPhase("map");
    }
    try {
      await startCamera();
      setPhase("running");
    } catch {
      setMsg(
        "The camera was turned down or isn't available, so here's the map view.",
      );
      setPhase("map");
    }
  };

  // Compass and tilt: smoothed, unwrapped at north.
  useEffect(() => {
    if (phase !== "running") return;
    const sn = sensor.current;
    const apply = (raw: number, beta: number | null, gamma: number | null) => {
      const angle = (screen.orientation?.angle ?? 0) as number;
      const h = (raw + angle + 360) % 360;
      if (!sn.have) {
        sn.heading = h;
        sn.have = true;
      } else
        sn.heading = (sn.heading + wrap(h - sn.heading) * 0.15 + 360) % 360;
      if (beta != null) sn.pitch = sn.pitch * 0.8 + (beta - 90) * 0.2;
      if (gamma != null) sn.roll = sn.roll * 0.8 + gamma * 0.2;
    };
    const ios = (e: DeviceOrientationEvent) => {
      const x = e as DeviceOrientationEvent & {
        webkitCompassHeading?: number;
        webkitCompassAccuracy?: number;
      };
      if (typeof x.webkitCompassHeading === "number") {
        apply(x.webkitCompassHeading, e.beta, e.gamma);
        setPoorCompass(
          (x.webkitCompassAccuracy ?? 0) > 25 ||
            (x.webkitCompassAccuracy ?? 0) < 0,
        );
      }
    };
    const abs = (e: DeviceOrientationEvent) => {
      if (e.alpha == null) return;
      apply(360 - e.alpha, e.beta, e.gamma);
    };
    window.addEventListener("deviceorientation", ios);
    window.addEventListener(
      "deviceorientationabsolute" as "deviceorientation",
      abs,
    );
    return () => {
      window.removeEventListener("deviceorientation", ios);
      window.removeEventListener(
        "deviceorientationabsolute" as "deviceorientation",
        abs,
      );
    };
  }, [phase]);

  // Battery: the camera stops when the page is hidden and comes back with it.
  useEffect(() => {
    if (phase !== "running") return;
    const vis = () =>
      document.hidden ? stopCamera() : void startCamera().catch(() => {});
    document.addEventListener("visibilitychange", vis);
    return () => {
      document.removeEventListener("visibilitychange", vis);
      stopCamera();
    };
  }, [phase, startCamera]);

  // The overlay, drawn at 30 fps (15 on low-tier phones).
  useEffect(() => {
    if (phase !== "running") return;
    const cv = canvas.current;
    if (!cv) return;
    const g = cv.getContext("2d")!;
    const low = document.documentElement.dataset.tier === "low";
    const dpr = Math.min(2, devicePixelRatio || 1);
    let raf = 0;
    let last = 0;
    const frame = (t: number) => {
      raf = requestAnimationFrame(frame);
      if (t - last < (low ? 66 : 33) || document.hidden) return;
      last = t;
      const W = cv.clientWidth * dpr;
      const H = cv.clientHeight * dpr;
      if (cv.width !== W || cv.height !== H) {
        cv.width = W;
        cv.height = H;
      }
      g.clearRect(0, 0, W, H);
      const sn = sensor.current;
      const hfov = W > H ? VFOV : HFOV;
      const vfov = W > H ? HFOV : VFOV;
      const X = (brg: number) => W / 2 + (wrap(brg - sn.heading) / hfov) * W;
      const Y = (elev: number) => H / 2 - ((elev - sn.pitch) / vfov) * H;
      // Compass strip.
      g.save();
      g.fillStyle = "rgba(4,6,12,0.55)";
      g.fillRect(0, 0, W, 44 * dpr);
      g.strokeStyle = "rgba(244,239,226,0.6)";
      g.fillStyle = "#f4efe2";
      g.font = `700 ${13 * dpr}px system-ui, sans-serif`;
      g.textAlign = "center";
      for (let d = 0; d < 360; d += 5) {
        const x = X(d);
        if (x < -20 || x > W + 20) continue;
        const major = d % 45 === 0;
        g.beginPath();
        g.moveTo(x, 44 * dpr);
        g.lineTo(x, (major ? 26 : 36) * dpr);
        g.lineWidth = dpr;
        g.stroke();
        if (major) g.fillText(compass(d), x, 20 * dpr);
      }
      g.fillStyle = "#f5c86b";
      g.beginPath();
      g.moveTo(W / 2 - 8 * dpr, 44 * dpr);
      g.lineTo(W / 2 + 8 * dpr, 44 * dpr);
      g.lineTo(W / 2, 54 * dpr);
      g.fill();
      g.restore();
      // Horizon.
      const hy = Y(0);
      g.strokeStyle = "rgba(245,200,107,0.35)";
      g.setLineDash([6 * dpr, 6 * dpr]);
      g.beginPath();
      g.moveTo(0, hy);
      g.lineTo(W, hy);
      g.stroke();
      g.setLineDash([]);
      // Farthest first, so near storms draw on top.
      const list = [...cellsRef.current].sort((a, b) => b.km - a.km);
      for (const c of list) {
        const dist = c.km * 1000;
        const top = c.topKft * 304.8 - (dist * dist) / (2 * R_EFF);
        const elev = (Math.atan2(Math.max(0, top), dist) * 180) / Math.PI;
        const rel = wrap(c.brg - sn.heading);
        const col = c.warn?.color ?? dbzColor(c.dbz);
        if (Math.abs(rel) > hfov / 2 + 3) {
          // Off screen: an arrow at the edge pointing the way to turn.
          const right = rel > 0;
          const ey = Math.min(H - 90 * dpr, Math.max(90 * dpr, hy));
          const ex = right ? W - 18 * dpr : 18 * dpr;
          g.fillStyle = col;
          g.globalAlpha = Math.max(0.35, 1 - c.km / 160);
          g.beginPath();
          g.moveTo(ex + (right ? 10 : -10) * dpr, ey);
          g.lineTo(ex - (right ? 8 : -8) * dpr, ey - 10 * dpr);
          g.lineTo(ex - (right ? 8 : -8) * dpr, ey + 10 * dpr);
          g.fill();
          g.font = `700 ${11 * dpr}px system-ui, sans-serif`;
          g.textAlign = right ? "right" : "left";
          g.fillText(
            `${Math.round(c.km * 0.621)} mi`,
            ex + (right ? -12 : 12) * dpr,
            ey + 24 * dpr,
          );
          g.globalAlpha = 1;
          continue;
        }
        const x = X(c.brg);
        const y0 = hy;
        const y1 = Y(elev);
        const w = Math.max(14, Math.min(90, 6000 / Math.max(5, c.km))) * dpr;
        const grad = g.createLinearGradient(0, y0, 0, y1);
        grad.addColorStop(0, `${col}aa`);
        grad.addColorStop(1, `${col}22`);
        g.fillStyle = grad;
        g.fillRect(x - w / 2, y1, w, y0 - y1);
        g.shadowColor = col;
        g.shadowBlur = 14 * dpr;
        g.strokeStyle = col;
        g.lineWidth = 2 * dpr;
        g.strokeRect(x - w / 2, y1, w, y0 - y1);
        g.shadowBlur = 0;
        if (c.meso || c.tvs) {
          // Rotation: a spinning ring at mid-height.
          const ry = (y0 + y1) / 2;
          g.save();
          g.translate(x, ry);
          g.rotate(t / 300);
          g.strokeStyle = c.tvs ? "#ff4fd8" : "#e040a0";
          g.lineWidth = 3 * dpr;
          g.beginPath();
          g.arc(0, 0, w * 0.6, 0, Math.PI * 1.5);
          g.stroke();
          g.restore();
        }
        // Motion across your view: toward the right or left.
        const toward = (c.drct + 180) % 360;
        const across = Math.sin(((toward - c.brg) * Math.PI) / 180);
        if (c.mph > 3 && Math.abs(across) > 0.2) {
          const ay = y1 + 14 * dpr;
          const len = 30 * dpr * Math.sign(across);
          g.strokeStyle = "#f5c86b";
          g.lineWidth = 3 * dpr;
          g.beginPath();
          g.moveTo(x, ay);
          g.lineTo(x + len, ay);
          g.stroke();
          g.beginPath();
          g.moveTo(x + len + Math.sign(across) * 8 * dpr, ay);
          g.lineTo(x + len, ay - 6 * dpr);
          g.lineTo(x + len, ay + 6 * dpr);
          g.fillStyle = "#f5c86b";
          g.fill();
        }
        // Label card.
        const lines = [
          kind(c),
          `${Math.round(c.km * 0.621)} mi ${compass(c.brg)} · from ${compass(c.drct)} at ${c.mph} mph`,
          `Tops ${Math.round(c.topKft)},000 ft${c.posh >= 50 ? ` · hail up to ${c.hailIn || 1} in` : ""}`,
          ...(c.warn ? [c.warn.event.toUpperCase()] : []),
        ];
        g.font = `600 ${12 * dpr}px system-ui, sans-serif`;
        const bw =
          Math.max(...lines.map((l) => g.measureText(l).width)) + 20 * dpr;
        const bh = (lines.length * 17 + 12) * dpr;
        const bx = Math.min(W - bw - 6 * dpr, Math.max(6 * dpr, x - bw / 2));
        const by = Math.max(60 * dpr, y1 - bh - 10 * dpr);
        g.fillStyle = "rgba(4,6,12,0.78)";
        g.strokeStyle = col;
        g.lineWidth = 1.5 * dpr;
        g.beginPath();
        g.roundRect(bx, by, bw, bh, 10 * dpr);
        g.fill();
        g.stroke();
        g.textAlign = "left";
        lines.forEach((l, i) => {
          g.fillStyle =
            i === 0 ? col : i === 3 ? (c.warn?.color ?? "#fff") : "#f4efe2";
          g.font = `${i === 0 || i === 3 ? 800 : 500} ${12 * dpr}px system-ui, sans-serif`;
          g.fillText(l, bx + 10 * dpr, by + (18 + i * 17) * dpr);
        });
      }
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [phase]);

  type SrcMap = {
    addSource: (i: string, s: object) => void;
    addLayer: (l: object) => void;
    getSource: (i: string) => { setData: (d: object) => void } | undefined;
  };
  const mapRef = useRef<SrcMap | null>(null);
  const putCells = () =>
    mapRef.current?.getSource("ar-cells")?.setData({
      type: "FeatureCollection",
      features: cellsRef.current.map((c) => ({
        type: "Feature",
        properties: { c: c.warn?.color ?? dbzColor(c.dbz) },
        geometry: { type: "Point", coordinates: [c.lon, c.lat] },
      })),
    });
  useEffect(() => {
    putCells();
    // Redrawn whenever the cells change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cells]);
  const onMap = ({ map }: ReadyMap) => {
    const m = map as unknown as SrcMap;
    m.addSource("ar-cells", {
      type: "geojson",
      data: { type: "FeatureCollection", features: [] },
    });
    m.addLayer({
      id: "ar-cells",
      type: "circle",
      source: "ar-cells",
      paint: {
        "circle-radius": 9,
        "circle-color": ["get", "c"],
        "circle-stroke-color": "#000",
        "circle-stroke-width": 1.5,
      },
    });
    mapRef.current = m;
    putCells();
  };

  const close = () => {
    stopCamera();
    history.length > 1 ? history.back() : (location.href = "/radar-model-runs");
  };

  return (
    <div className={s.root}>
      {phase === "intro" && (
        <div className={s.intro}>
          <h1>AR Storm View</h1>
          <p>
            Point your phone at the sky. Every storm within about 90 miles is
            drawn where it stands: how far, how tall, how strong, which way
            it&apos;s going, and any warning it&apos;s in.
          </p>
          <ul>
            <li>
              Uses your camera, compass and location (nothing is recorded or
              sent anywhere).
            </li>
            <li>
              Hold the phone upright and away from metal for a steady compass.
            </li>
          </ul>
          <button type="button" className={s.go} onClick={start}>
            Start AR
          </button>
          <button
            type="button"
            className={s.alt}
            onClick={() => setPhase("map")}
          >
            Use the map view instead
          </button>
          <Link href="/radar-model-runs" className={s.alt}>
            Back to Radar
          </Link>
          {msg && <p className={s.msg}>{msg}</p>}
          <p className={s.disc}>
            Positions are estimates from radar; never use AR to approach a
            storm.
          </p>
        </div>
      )}
      {phase === "running" && (
        <>
          <video ref={video} className={s.video} playsInline muted autoPlay />
          <canvas ref={canvas} className={s.canvas} />
          {poorCompass && (
            <p className={s.hint}>
              Compass is unsure: move your phone in a figure 8.
            </p>
          )}
          <div className={s.hud}>
            <span>
              {cells == null
                ? "Finding storms near you…"
                : cells.length
                  ? `${cells.length} storm${cells.length === 1 ? "" : "s"} within 90 mi`
                  : "No storms within 90 miles right now"}
              {updated
                ? ` · radar ${new Date(updated).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`
                : ""}
            </span>
            <small>
              Positions are estimates from radar; never use AR to approach a
              storm.
            </small>
          </div>
          <button
            type="button"
            className={s.close}
            onClick={close}
            aria-label="Close AR"
          >
            ✕
          </button>
          <button
            type="button"
            className={s.mapBtn}
            onClick={() => (stopCamera(), setPhase("map"))}
          >
            Map view
          </button>
          {msg && <p className={s.msg}>{msg}</p>}
        </>
      )}
      {phase === "map" && (
        <div className={s.mapWrap}>
          {msg && <p className={s.msgTop}>{msg}</p>}
          {pos ? (
            <WeatherMap
              center={[pos.lon, pos.lat]}
              zoom={6.5}
              label="Storms near you"
              className={s.map}
              page="ar"
              actions={false}
              onReady={onMap}
            />
          ) : (
            <p className={s.msg}>Waiting for your location…</p>
          )}
          <div className={s.hud}>
            <span>
              {cells
                ? `${cells.length} storm${cells.length === 1 ? "" : "s"} within 90 mi`
                : "Finding storms near you…"}
            </span>
          </div>
          <button
            type="button"
            className={s.close}
            onClick={close}
            aria-label="Close"
          >
            ✕
          </button>
        </div>
      )}
    </div>
  );
}
