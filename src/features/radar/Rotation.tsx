"use client";

import { pollWhileVisible } from "@/lib/client/poll";
import { useEffect, useState, type RefObject } from "react";
import { pick } from "@/lib/colors/pick";
import { useOwnColors } from "@/lib/colors/useOwnColors";
import s from "./Radar.module.css";

type Any = {
  getSource: (id: string) => unknown;
  addSource: (id: string, src: object) => void;
  removeSource: (id: string) => void;
  getLayer: (id: string) => unknown;
  addLayer: (l: object, before?: string) => void;
  removeLayer: (id: string) => void;
};
type Data = {
  span: string;
  valid?: string;
  bbox?: number[];
  png?: string;
  empty?: boolean;
};

export const ROTATION_RAMP = [
  { v: 4, key: "rotation:4", def: "#3b1a5a", a: 0, label: "" },
  { v: 6, key: "rotation:6", def: "#8b2fc9", a: 0.75, label: "Weak" },
  { v: 8, key: "rotation:8", def: "#e040a0", a: 0.9, label: "Moderate" },
  { v: 10, key: "rotation:10", def: "#ff7a50", a: 0.95, label: "Strong" },
  { v: 14, key: "rotation:14", def: "#ffe08a", a: 1, label: "Intense" },
  { v: 20, key: "rotation:20", def: "#ffffff", a: 1, label: "Extreme" },
];
const SPANS = [
  ["", "Off"],
  ["60", "1 h"],
  ["240", "4 h"],
  ["1440", "24 h"],
] as const;
const hex = (h: string) =>
  [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

/**
 * Rotation Tracks (F11): NOAA MRMS's record of where storms rotated in the last hour, 4 hours or
 * day, over the radar. The server sends the values as a small greyscale PNG; the colors are
 * applied here (Admin → Map & data colors → Rotation tracks).
 */
export function Rotation({
  map,
  ready,
}: {
  map: RefObject<unknown>;
  ready: boolean;
}) {
  const colors = useOwnColors();
  const [span, setSpan] = useState<"" | "60" | "240" | "1440">("");
  const [d, setD] = useState<{ span: string; v: Data | "error" } | null>(null);

  useEffect(() => {
    if (!span) return;
    let on = true;
    const pull = () =>
      fetch(`/api/radar/rotation?w=${span}`)
        .then((r) => (r.ok ? r.json() : Promise.reject()))
        .then((v: Data) => on && setD({ span, v }))
        .catch(() => on && setD({ span, v: "error" }));
    const stop = pollWhileVisible(pull, 180_000);
    return () => {
      on = false;
      stop();
    };
  }, [span]);

  const data = span && d?.span === span && d.v !== "error" ? d.v : null;
  useEffect(() => {
    const m = map.current as Any | null;
    const drop = () => {
      if (!m) return;
      try {
        if (m.getLayer("rotation")) m.removeLayer("rotation");
        if (m.getSource("rotation")) m.removeSource("rotation");
      } catch {
        /* style changing */
      }
    };
    if (!ready || !m || !data?.png || !data.bbox) return drop;
    let gone = false;
    const img = new Image();
    img.onload = () => {
      if (gone) return;
      const c = document.createElement("canvas");
      c.width = img.width;
      c.height = img.height;
      const g = c.getContext("2d", { willReadFrequently: true });
      if (!g) return;
      g.drawImage(img, 0, 0);
      const px = g.getImageData(0, 0, c.width, c.height);
      const stops = ROTATION_RAMP.map((r) => ({
        ...r,
        rgb: hex(pick(colors, r.key, r.def)),
      }));
      const lut = new Uint8ClampedArray(256 * 4);
      for (let v = 0; v < 256; v++) {
        if (v < stops[0].v) continue;
        let k = 0;
        while (k < stops.length - 2 && v > stops[k + 1].v) k++;
        const [a, b] = [stops[k], stops[k + 1]];
        const t = Math.max(0, Math.min(1, (v - a.v) / (b.v - a.v)));
        for (let i = 0; i < 3; i++)
          lut[v * 4 + i] = a.rgb[i] + (b.rgb[i] - a.rgb[i]) * t;
        lut[v * 4 + 3] = 255 * (a.a + (b.a - a.a) * t);
      }
      for (let i = 0; i < px.data.length; i += 4) {
        const v = px.data[i];
        px.data[i] = lut[v * 4];
        px.data[i + 1] = lut[v * 4 + 1];
        px.data[i + 2] = lut[v * 4 + 2];
        px.data[i + 3] = lut[v * 4 + 3];
      }
      g.putImageData(px, 0, 0);
      const [w, so, e, n] = data.bbox!;
      drop();
      try {
        m.addSource("rotation", {
          type: "image",
          url: c.toDataURL("image/png"),
          coordinates: [
            [w, n],
            [e, n],
            [e, so],
            [w, so],
          ],
        });
        // On top: the radar's frames go in under it (RadarMap).
        m.addLayer({
          id: "rotation",
          type: "raster",
          source: "rotation",
          paint: {
            "raster-fade-duration": 0,
            "raster-resampling": "nearest",
          },
        });
      } catch {
        /* style changing */
      }
    };
    img.src = `data:image/png;base64,${data.png}`;
    return () => {
      gone = true;
      drop();
    };
  }, [map, ready, data, colors]);

  const status = !span
    ? null
    : !d || d.span !== span
      ? "Loading rotation tracks…"
      : d.v === "error"
        ? "MRMS isn't answering right now."
        : d.v.empty
          ? `No rotation in the last ${span === "60" ? "hour" : span === "240" ? "4 hours" : "24 hours"}.`
          : `Where storms rotated in the last ${span === "60" ? "hour" : span === "240" ? "4 hours" : "24 hours"} (NOAA MRMS, ${new Date(d.v.valid!).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}).`;
  return (
    <div className="grid gap-1.5">
      <div className={s.row} role="group" aria-label="Rotation tracks">
        <span>Rotation tracks</span>
        {SPANS.map(([v, l]) => (
          <button
            key={v || "off"}
            type="button"
            aria-pressed={span === v}
            onClick={() => setSpan(v)}
          >
            {l}
          </button>
        ))}
      </div>
      {status && (
        <div className="grid gap-1">
          <p className={s.desc}>{status}</p>
          {data?.png && (
            <div className={s.legend}>
              {ROTATION_RAMP.slice(1).map((r) => (
                <span key={r.key}>
                  <i style={{ background: pick(colors, r.key, r.def) }} />
                  {r.label}
                </span>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
