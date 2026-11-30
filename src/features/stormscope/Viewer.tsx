"use client";

import { useEffect, useRef, useState } from "react";

/**
 * The StormScope 3D viewer (docs/13 §13): a three.js ray-march of a radar volume (PNG atlases +
 * manifest). One-finger orbit, pinch zoom; fields, cuts and opacity from the controls below.
 */
type Api = { set: (p: object) => Promise<void>; dispose: () => void };

const FIELDS = [
  { id: "reflectivity", overlay: "", label: "Reflectivity" },
  { id: "reflectivity", overlay: "azshear", label: "Rotation + reflectivity" },
  { id: "azshear", overlay: "", label: "Rotation" },
  { id: "srv", overlay: "", label: "Storm-relative velocity" },
  {
    id: "cross_correlation_ratio",
    overlay: "",
    label: "Correlation coefficient",
  },
];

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
  const [field, setField] = useState(0);
  const [cutTop, setCutTop] = useState(1);
  const [cutNS, setCutNS] = useState(0);
  const [opac, setOpac] = useState(1.2);
  const [state, setState] = useState<"loading" | "ok" | "error">("loading");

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
        state: { steps: tier === "high" ? 1200 : tier === "low" ? 300 : 700 },
      })) as Api;
      if (gone) return a.dispose();
      api.current = a;
      setState("ok");
    })().catch(() => !gone && setState("error"));
    return () => {
      gone = true;
      api.current?.dispose();
      api.current = null;
    };
  }, [base]);

  const set = (p: object) => void api.current?.set(p);
  const f = FIELDS[field];
  return (
    <div className="grid gap-3">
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
      <div
        className="flex gap-1.5 overflow-x-auto"
        role="group"
        aria-label="Field"
      >
        {FIELDS.map((x, i) =>
          reflOnly && i > 0 ? null : (
            <button
              key={x.label}
              type="button"
              className={pill}
              aria-pressed={i === field}
              onClick={() => {
                setField(i);
                set({ field: x.id, overlay: x.overlay });
              }}
            >
              {x.label}
            </button>
          ),
        )}
      </div>
      {(
        [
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
            step={0.01}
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
      <p className="text-xs text-muted">
        Showing {f.label.toLowerCase()}. Drag to turn, pinch or scroll to zoom.
      </p>
    </div>
  );
}
