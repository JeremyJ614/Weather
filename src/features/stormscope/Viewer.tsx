"use client";

import { useEffect, useRef, useState } from "react";
import { mapboxToken } from "@/features/map/provider";

/**
 * The StormScope 3D viewer (docs/13 §13): a three.js ray-march of a radar volume (PNG atlases +
 * manifest). One-finger orbit, pinch zoom; fields, cuts and opacity from the controls below.
 */
type Couplet = {
  dv: number;
  top_km: number;
  debris: boolean;
};
type Man = {
  couplet?: Couplet;
  shape: number[];
  dz: number;
  frames: { time?: string; fields: Record<string, unknown> }[];
};
type Api = {
  set: (p: object) => Promise<void>;
  dispose: () => void;
  man: Man;
};

/** `cut`: show only the lowest this many km (the couplet view). */
const FIELDS: { id: string; overlay: string; label: string; cut?: number }[] = [
  { id: "reflectivity", overlay: "", label: "Reflectivity" },
  { id: "reflectivity", overlay: "azshear", label: "Rotation + reflectivity" },
  { id: "azshear", overlay: "", label: "Rotation" },
  { id: "srv", overlay: "", label: "Storm-relative velocity" },
  {
    id: "cross_correlation_ratio",
    overlay: "",
    label: "Correlation coefficient",
  },
  { id: "srv", overlay: "", label: "Couplet, lowest 3 km", cut: 3 },
];

/** A dark map for volumes built without one (live builds): Mapbox's static image of the box. */
export function groundUrl(m: {
  origin: [number, number];
  shape: number[];
  dx: number;
}) {
  const token = mapboxToken();
  if (!token) return null;
  const w = m.shape[2] * m.dx;
  const z = Math.log2(
    (40075016.686 * Math.cos((m.origin[0] * Math.PI) / 180) * 640) / (512 * w),
  );
  return `https://api.mapbox.com/styles/v1/mapbox/dark-v11/static/${m.origin[1].toFixed(4)},${m.origin[0].toFixed(4)},${z.toFixed(3)},0/640x640@2x?access_token=${token}&attribution=false&logo=false`;
}

const pill =
  "flex-none min-h-9 rounded-full border border-line px-3 text-xs font-bold aria-pressed:border-[var(--lit-line)] aria-pressed:bg-[var(--lit)] aria-pressed:text-accent";

export function Viewer({
  base,
  reflOnly = false,
}: {
  base: string;
  reflOnly?: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const api = useRef<Api | null>(null);
  // Level II events open on rotation inside a faint storm: the tornado reads at once.
  const [field, setField] = useState(reflOnly ? 0 : 1);
  const [cutTop, setCutTop] = useState(1);
  const [cutNS, setCutNS] = useState(0);
  const [opac, setOpac] = useState(1.2);
  const [thresh, setThresh] = useState(reflOnly ? 26 : 30);
  const [mark, setMark] = useState(true);
  const [cp, setCp] = useState<{ c: Couplet; topKm: number } | null>(null);
  /** The fields this scan has (no correlation coefficient before dual polarization). */
  const [has, setHas] = useState<string[] | null>(null);
  const [state, setState] = useState<"loading" | "ok" | "error">("loading");
  // Loops (several scans): which one is showing, and whether it plays.
  const [times, setTimes] = useState<string[]>([]);
  const [frame, setFrame] = useState(0);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let gone = false;
    (async () => {
      const [THREE, { createScope }] = await Promise.all([
        import("three"),
        import("./engine"),
      ]);
      if (gone) return;
      const tier = document.documentElement.dataset.tier;
      const a = (await createScope(THREE, el, {
        base,
        groundUrl,
        state: {
          steps: tier === "high" ? 1200 : tier === "low" ? 300 : 700,
          thresh: reflOnly ? 26 : 30,
          ...(reflOnly ? {} : { overlay: "azshear" }),
        },
      })) as Api;
      if (gone) return a.dispose();
      api.current = a;
      const c = a.man.couplet;
      setHas(Object.keys(a.man.frames[0].fields));
      setTimes(a.man.frames.map((x) => x.time ?? ""));
      setFrame(0);
      setCp(c ? { c, topKm: (a.man.shape[0] * a.man.dz) / 1000 } : null);
      setState("ok");
    })().catch(() => !gone && setState("error"));
    return () => {
      gone = true;
      api.current?.dispose();
      api.current = null;
    };
  }, [base, reflOnly]);

  const set = (p: object) => void api.current?.set(p);
  // Play the loop: the next scan shows once the one before has drawn (textures load once).
  useEffect(() => {
    if (!playing || times.length < 2) return;
    let on = true;
    let i = frame;
    (async () => {
      while (on) {
        i = (i + 1) % times.length;
        await api.current?.set({ frame: i });
        if (!on) break;
        setFrame(i);
        await new Promise((r) =>
          setTimeout(r, i === times.length - 1 ? 1400 : 550),
        );
      }
    })();
    return () => {
      on = false;
    };
    // frame only seeds where playing starts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, times]);
  const scanTime = (t: string) =>
    t
      ? new Date(t.replace(" ", "T")).toLocaleString("en-US", {
          month: "short",
          day: "numeric",
          hour: "numeric",
          minute: "2-digit",
          timeZoneName: "short",
        })
      : "";
  const f = FIELDS[field];
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
      <div
        ref={box}
        className="relative h-[min(62vh,32rem)] min-h-80 touch-none overflow-hidden rounded-2xl border border-line bg-[#07080d]"
        aria-label="3D radar volume: drag to turn, pinch to zoom"
      >
        {state !== "ok" && (
          <p className="absolute inset-0 grid place-items-center text-sm text-muted">
            {state === "loading"
              ? "Loading the 3D scan…"
              : "This device couldn't draw the 3D scan (it needs WebGL 2)."}
          </p>
        )}
      </div>
      {state === "ok" && times.length > 1 && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-surface px-3 py-2">
          <button
            type="button"
            onClick={() => setPlaying(!playing)}
            className="min-h-10 rounded-full border border-[var(--lit-line)] bg-[var(--lit)] px-4 text-sm font-bold text-accent"
            aria-label={playing ? "Pause the loop" : "Play the loop"}
          >
            {playing ? "Pause" : "Play"}
          </button>
          <input
            type="range"
            min={0}
            max={times.length - 1}
            value={frame}
            onChange={(e) => {
              setPlaying(false);
              const i = Number(e.target.value);
              setFrame(i);
              set({ frame: i });
            }}
            aria-label="Scan"
            className="min-w-0 flex-1"
          />
          <span className="text-xs text-muted tabular-nums">
            Scan {frame + 1} of {times.length} · {scanTime(times[frame])}
          </span>
        </div>
      )}
      <div
        className="flex gap-1.5 overflow-x-auto"
        role="group"
        aria-label="Field"
      >
        {FIELDS.map((x, i) =>
          (reflOnly && i > 0) ||
          (x.cut && !cp) ||
          (has &&
            ![x.id, x.overlay]
              .filter(Boolean)
              .every((k) => has.includes(k))) ? null : (
            <button
              key={x.label}
              type="button"
              className={pill}
              aria-pressed={i === field}
              onClick={() => {
                setField(i);
                const cut = x.cut && cp ? Math.min(1, x.cut / cp.topKm) : 1;
                setCutTop(cut);
                set({ field: x.id, overlay: x.overlay, cutTop: cut });
              }}
            >
              {x.label}
            </button>
          ),
        )}
      </div>
      {(
        [
          ...(f.id === "reflectivity"
            ? ([
                [
                  `Lightest rain shown: ${thresh} dBZ`,
                  thresh,
                  15,
                  50,
                  setThresh,
                  "thresh",
                ],
              ] as const)
            : []),
          ["Cut from the top", cutTop, 0.1, 1, setCutTop, "cutTop"],
          ["Cross-section (south → north)", cutNS, 0, 0.95, setCutNS, "cutNS"],
          ["Opacity", opac, 0.3, 2.5, setOpac, "opac"],
        ] as const
      ).map(([label, v, min, max, setV, key]) => (
        <label key={key} className="grid gap-1 text-xs text-muted">
          {label}
          <input
            type="range"
            min={min}
            max={max}
            step={key === "thresh" ? 1 : 0.01}
            value={v}
            onChange={(e) => {
              const n = Number(e.target.value);
              setV(n);
              set({ [key]: n });
            }}
            className="w-full accent-[var(--accent)]"
          />
        </label>
      ))}
      {cp && (
        <div className="panel grid gap-2 p-3">
          <p className="text-sm">
            <b className="text-accent">Tornado couplet</b>: winds{" "}
            {Math.round(cp.c.dv * 2.237)} mph apart (ΔV {cp.c.dv} m/s) across
            about a mile, rotation tracked up to {cp.c.top_km} km
            {cp.c.debris
              ? "; debris lofted (low correlation in heavy echo)"
              : ""}
            .
          </p>
          <label className="flex min-h-9 items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={mark}
              onChange={(e) => {
                setMark(e.target.checked);
                set({ mark: e.target.checked });
              }}
              className="size-4"
            />
            Mark the tornado (the pink line follows its rotation upward)
          </label>
        </div>
      )}
      <p className="text-xs text-muted">
        Showing {f.label.toLowerCase()}. Drag to turn, pinch or scroll to zoom.
      </p>
    </div>
  );
}
