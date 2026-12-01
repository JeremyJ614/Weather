"use client";

/** Admin → AR products and settings: StormScope 3D's set, plus the camera's own. */
export type Product = {
  label: string;
  field: string;
  overlay?: string;
  /** Only the lowest this many km (the couplet view). */
  cut?: number;
};
export const PRODUCTS: Product[] = [
  { label: "Reflectivity", field: "reflectivity" },
  { label: "Velocity", field: "velocity" },
  { label: "Storm-relative velocity", field: "srv" },
  { label: "Rotation", field: "azshear" },
  {
    label: "Rotation + reflectivity",
    field: "reflectivity",
    overlay: "azshear",
  },
  { label: "Debris (correlation)", field: "cross_correlation_ratio" },
  { label: "Couplet, lowest 3 km", field: "srv", cut: 3 },
];

export type ArSettings = {
  product: number;
  /** Reflectivity shown from this many dBZ up. */
  thresh: number;
  opac: number;
  /** Vertical stretch in the camera view (1 = true height). */
  height: number;
  /** The top of the volume shown, 0.1 to 1. */
  top: number;
  mark: boolean;
  /** Camera only: turn the storms to line up with the real sky (degrees, + = right). */
  turn: number;
  /** Camera only: the view's vertical field of view (degrees), to match the camera. */
  fov: number;
  /** Camera only, example and saved storms: how far in front of you it stands (km). */
  km: number;
  /** Camera only: nothing drawn within this many km of you (the rain you're standing in). */
  clear: number;
};
export const START: ArSettings = {
  product: 0,
  thresh: 35,
  opac: 1.2,
  height: 1,
  top: 1,
  mark: true,
  turn: 0,
  fov: 62,
  km: 30,
  clear: 3,
};

/** The engine's state for these settings. */
export function engineState(
  s: ArSettings,
  man: { shape: number[]; dz: number; dx: number },
  ve: number,
  camera = false,
) {
  const p = PRODUCTS[s.product] ?? PRODUCTS[0];
  const topKm = (man.shape[0] * man.dz) / 1000;
  return {
    field: p.field,
    overlay: p.overlay ?? "",
    thresh: s.thresh,
    // Over the camera a little lighter, so the sky shows through.
    opac: camera ? s.opac * 0.7 : s.opac,
    ve,
    cutTop: p.cut ? Math.min(1, p.cut / topKm) : s.top,
    mark: s.mark,
    near: camera ? (s.clear * 1000) / (man.shape[2] * man.dx) : 0,
  };
}

const pill =
  "flex-none min-h-9 rounded-full border border-line px-3 text-xs font-bold aria-pressed:border-[var(--lit-line)] aria-pressed:bg-[var(--lit)] aria-pressed:text-accent";

function Slide({
  label,
  value,
  min,
  max,
  step,
  show,
  on,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  show: string;
  on: (v: number) => void;
}) {
  return (
    <label className="grid gap-1 text-xs">
      <span className="flex justify-between gap-2">
        <b>{label}</b>
        <span className="tabular-nums text-muted">{show}</span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => on(Number(e.target.value))}
      />
    </label>
  );
}

export function ArControls({
  set,
  change,
  has,
  front,
  camera = false,
}: {
  set: ArSettings;
  change: (p: Partial<ArSettings>) => void;
  /** The fields this scan has. */
  has: string[];
  /** Placed in front of you (examples and saved scans away from you). */
  front: boolean;
  camera?: boolean;
}) {
  const ok = (p: Product) =>
    has.includes(p.field) && (!p.overlay || has.includes(p.overlay));
  const p = PRODUCTS[set.product];
  return (
    <div className="grid gap-3">
      <div
        className="flex gap-1.5 overflow-x-auto pb-1"
        role="group"
        aria-label="Product"
      >
        {PRODUCTS.map((x, i) =>
          ok(x) ? (
            <button
              key={x.label}
              type="button"
              className={pill}
              aria-pressed={set.product === i}
              onClick={() => change({ product: i })}
            >
              {x.label}
            </button>
          ) : null,
        )}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {p?.field === "reflectivity" && (
          <Slide
            label="Show from"
            value={set.thresh}
            min={5}
            max={55}
            step={1}
            show={`${set.thresh} dBZ`}
            on={(v) => change({ thresh: v })}
          />
        )}
        <Slide
          label="Opacity"
          value={set.opac}
          min={0.3}
          max={3}
          step={0.1}
          show={`${set.opac.toFixed(1)}×`}
          on={(v) => change({ opac: v })}
        />
        {!p?.cut && (
          <Slide
            label="Top of the storm shown"
            value={set.top}
            min={0.1}
            max={1}
            step={0.05}
            show={`${Math.round(set.top * 100)}%`}
            on={(v) => change({ top: v })}
          />
        )}
        {camera && (
          <Slide
            label="Height"
            value={set.height}
            min={1}
            max={4}
            step={0.25}
            show={set.height === 1 ? "true height" : `${set.height}× taller`}
            on={(v) => change({ height: v })}
          />
        )}
        {camera && (
          <Slide
            label="Turn the storms"
            value={set.turn}
            min={-45}
            max={45}
            step={1}
            show={`${set.turn > 0 ? "+" : ""}${set.turn}°`}
            on={(v) => change({ turn: v })}
          />
        )}
        {camera && (
          <Slide
            label="Match the camera's zoom"
            value={set.fov}
            min={35}
            max={85}
            step={1}
            show={`${set.fov}°`}
            on={(v) => change({ fov: v })}
          />
        )}
        {camera && (
          <Slide
            label="Clear around you"
            value={set.clear}
            min={0}
            max={20}
            step={0.5}
            show={set.clear ? `${(set.clear * 0.621).toFixed(1)} mi` : "off"}
            on={(v) => change({ clear: v })}
          />
        )}
        {camera && front && (
          <Slide
            label="Storm distance"
            value={set.km}
            min={4}
            max={60}
            step={1}
            show={`${Math.round(set.km * 0.621)} mi`}
            on={(v) => change({ km: v })}
          />
        )}
      </div>
      <label className="flex min-h-9 items-center gap-2 text-xs font-bold">
        <input
          type="checkbox"
          checked={set.mark}
          onChange={(e) => change({ mark: e.target.checked })}
        />
        Mark the rotation column
      </label>
    </div>
  );
}
