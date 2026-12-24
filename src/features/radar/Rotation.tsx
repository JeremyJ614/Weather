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
  valid: string;
  /** The picture (a blob: address), or none when nothing rotated. */
  url: string | null;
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
/** The lower 48, as the tracks are drawn. */
const BOX = [-128, 22, -64, 52];

/**
 * Rotation Tracks (F11): NOAA MRMS's record of where storms rotated in the last hour, 4 hours or
 * day, over the radar. This device reads NOAA's newest file (every 2 minutes) and draws it in the
 * owner's colors (Admin → Map & data colors → Rotation tracks); the server does nothing.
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
  const ramp = ROTATION_RAMP.slice(1);
  const paint = ramp.map((r) => pick(colors, r.key, r.def)).join();

  useEffect(() => {
    if (!span) return;
    let on = true;
    let url: string | null = null;
    let seen = "";
    const pull = async () => {
      const [{ newestMrms }, { drawMrms }] = await Promise.all([
        import("@/lib/radar/mrms"),
        import("@/features/models/frames"),
      ]);
      const f = await newestMrms(`RotationTrack${span}min_00.50`);
      if (!f) throw new Error("no file");
      if (!on || f.key === seen) return;
      const r = await drawMrms({
        mrms: f.key,
        want: { none: 0, fill: 0 },
        scale: { levels: ramp.map((x) => x.v) },
        colors: paint.split(","),
        box: BOX,
        width: 3200,
      });
      if (!on) return;
      seen = f.key;
      const old = url;
      url = (r.top ?? 0) >= ramp[0].v ? URL.createObjectURL(r.png) : null;
      setD({ span, v: { span, valid: f.valid, url } });
      if (old) setTimeout(() => URL.revokeObjectURL(old), 15000);
    };
    const stop = pollWhileVisible(
      () => pull().catch(() => on && !seen && setD({ span, v: "error" })),
      120_000,
    );
    return () => {
      on = false;
      stop();
      const old = url;
      if (old) setTimeout(() => URL.revokeObjectURL(old), 15000);
    };
    // `paint` stands for the colors.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [span, paint]);

  const data = span && d?.span === span && d.v !== "error" ? d.v : null;
  const url = data?.url ?? null;
  useEffect(() => {
    const m = map.current as Any | null;
    if (!ready || !m || !url) return;
    const [w, so, e, n] = BOX;
    try {
      m.addSource("rotation", {
        type: "image",
        url,
        coordinates: [
          [w, n],
          [e, n],
          [e, so],
          [w, so],
        ],
      });
      // The radar's frames go in under it (RadarMap), the storm tracker stays over it.
      m.addLayer(
        {
          id: "rotation",
          type: "raster",
          source: "rotation",
          paint: { "raster-fade-duration": 0 },
        },
        m.getLayer("storm-cone") ? "storm-cone" : undefined,
      );
    } catch {
      /* style changing */
    }
    return () => {
      try {
        if (m.getLayer("rotation")) m.removeLayer("rotation");
        if (m.getSource("rotation")) m.removeSource("rotation");
      } catch {
        /* style changing */
      }
    };
  }, [map, ready, url]);

  const status = !span
    ? null
    : !d || d.span !== span
      ? "Loading rotation tracks…"
      : d.v === "error"
        ? "MRMS isn't answering right now."
        : !d.v.url
          ? `No rotation in the last ${span === "60" ? "hour" : span === "240" ? "4 hours" : "24 hours"}.`
          : `Where storms rotated in the last ${span === "60" ? "hour" : span === "240" ? "4 hours" : "24 hours"} (NOAA MRMS, ${new Date(d.v.valid).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}).`;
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
          {url && (
            <div className={s.legend}>
              {ramp.map((r) => (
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
