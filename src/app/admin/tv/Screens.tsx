"use client";

import { useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { GripVertical, Move, X } from "lucide-react";
import type {
  SceneSetting,
  SizeId,
  TvSettings,
  TvView,
} from "@/lib/tv/settings";
import { SCENE_BY_ID } from "@/features/tv/scenes";
import { TvPreview, SizeTabs, type PreviewEvent } from "./Preview";
import { Switch, input, rowsOf } from "./parts";
import s from "./TvAdmin.module.css";

const ModelPick = dynamic(() => import("./ModelPick"));

/**
 * Admin → Weather Center TV → Screens. The screens that play, in their order, at the top (drag
 * the grip, or "Move to" any place); every screen below to switch on or off. Each playing screen
 * can have a start view: frame its map in the live preview and keep it.
 */
export function Screens({
  cfg,
  set,
}: {
  cfg: TvSettings;
  set: (c: TvSettings) => void;
}) {
  const rows = useMemo(() => rowsOf(cfg), [cfg]);
  const active = rows.filter((r) => r.on);
  const idle = rows.filter((r) => !r.on);
  const [filter, setFilter] = useState("");
  const [viewFor, setViewFor] = useState<string | null>(null);
  const setRows = (next: SceneSetting[]) => set({ ...cfg, scenes: next });
  const patch = (id: string, p: Partial<SceneSetting>) =>
    setRows(rows.map((x) => (x.id === id ? { ...x, ...p } : x)));
  // The play order is the active screens in order; switched-off screens keep theirs after.
  const order = (next: SceneSetting[]) => setRows([...next, ...idle]);
  const moveTo = (from: number, to: number) => {
    const a = [...active];
    const [it] = a.splice(from, 1);
    a.splice(Math.max(0, Math.min(a.length, to)), 0, it);
    order(a);
  };

  // Drag to reorder: the row follows the finger; it lands where it's dropped.
  const list = useRef<HTMLOListElement>(null);
  const [drag, setDrag] = useState<{ from: number; to: number } | null>(null);
  const grab = (i: number) => (e: React.PointerEvent) => {
    const ol = list.current;
    if (!ol) return;
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const mids = [...ol.children].map((li) => {
      const r = li.getBoundingClientRect();
      return r.top + r.height / 2;
    });
    const at = (y: number) => {
      let k = mids.findIndex((m) => y < m);
      if (k < 0) k = mids.length - 1;
      return k;
    };
    setDrag({ from: i, to: i });
    let to = i;
    const move = (ev: PointerEvent) => {
      to = at(ev.clientY);
      setDrag({ from: i, to });
    };
    const up = () => {
      removeEventListener("pointermove", move);
      removeEventListener("pointerup", up);
      setDrag(null);
      if (to !== i) moveTo(i, to);
    };
    addEventListener("pointermove", move);
    addEventListener("pointerup", up);
  };

  const shown = (r: SceneSetting) => {
    const d = SCENE_BY_ID.get(r.id)!;
    return (
      !filter ||
      `${d.name} ${d.group}`.toLowerCase().includes(filter.toLowerCase())
    );
  };
  const minutes = Math.round(active.reduce((a, r) => a + r.secs + 2, 0) / 60);

  return (
    <div className="grid gap-4">
      <section className="panel grid gap-3 p-4">
        <div className={s.row}>
          <Switch
            on={cfg.shuffle}
            set={(shuffle) => set({ ...cfg, shuffle })}
            label="Shuffle the order each time through"
          />
        </div>
        <h2 className="text-lg font-semibold text-accent">
          Playing, in order ({active.length})
        </h2>
        <p className="text-xs text-muted">
          One pass takes about {minutes} minutes. Drag the grip to reorder, or
          pick a place in “Move to”.
        </p>
        <ol ref={list} className="grid gap-2">
          {active.map((r, i) => {
            const d = SCENE_BY_ID.get(r.id)!;
            const lifted = drag?.from === i;
            const gap = drag && !lifted && drag.to === i;
            return (
              <li
                key={r.id}
                className={s.scene}
                data-lifted={lifted ? "" : undefined}
                data-gap={
                  gap ? (drag.to > drag.from ? "after" : "before") : undefined
                }
              >
                <button
                  type="button"
                  className={s.grip}
                  onPointerDown={grab(i)}
                  aria-label={`Drag ${d.name}`}
                >
                  <GripVertical className="size-4" aria-hidden />
                </button>
                <b className={s.num}>{i + 1}</b>
                <span className={s.grow}>
                  <b>{d.name}</b>
                  <small>
                    {d.group}
                    {r.view ? " · start view set" : ""}
                  </small>
                </span>
                <label className={s.secs}>
                  <input
                    type="number"
                    min={5}
                    max={120}
                    value={r.secs}
                    onChange={(e) =>
                      patch(r.id, { secs: Number(e.target.value) || d.secs })
                    }
                  />
                  s
                </label>
                <select
                  className={s.moveTo}
                  value=""
                  aria-label={`Move ${d.name} to`}
                  onChange={(e) => moveTo(i, Number(e.target.value))}
                >
                  <option value="">Move to</option>
                  <option value={0}>First</option>
                  {active.map((_, k) =>
                    k === i ? null : (
                      <option key={k} value={k}>
                        #{k + 1}
                      </option>
                    ),
                  )}
                  <option value={active.length - 1}>Last</option>
                </select>
                {d.map !== "none" && (
                  <button
                    type="button"
                    className={s.mini}
                    data-on={viewFor === r.id ? "" : undefined}
                    onClick={() => setViewFor(viewFor === r.id ? null : r.id)}
                  >
                    <Move className="size-3.5" aria-hidden /> Start view
                  </button>
                )}
                <button
                  type="button"
                  className={s.mini}
                  onClick={() => patch(r.id, { on: false })}
                  aria-label={`Stop playing ${d.name}`}
                >
                  <X className="size-3.5" aria-hidden />
                </button>
                {d.opts?.map((o) => (
                  <label key={o.key} className={s.opt}>
                    {o.label}
                    {o.type === "field" || o.type === "run" ? (
                      <ModelPick
                        o={o}
                        value={String(r.opt?.[o.key] ?? o.def)}
                        pick={(v) =>
                          patch(r.id, { opt: { ...r.opt, [o.key]: v } })
                        }
                      />
                    ) : o.type === "select" ? (
                      <select
                        className={input}
                        value={String(r.opt?.[o.key] ?? o.def)}
                        onChange={(e) =>
                          patch(r.id, {
                            opt: { ...r.opt, [o.key]: e.target.value },
                          })
                        }
                      >
                        {o.choices?.map(([v, l]) => (
                          <option key={v} value={v}>
                            {l}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        className={input}
                        type={o.type}
                        value={String(r.opt?.[o.key] ?? o.def)}
                        onChange={(e) =>
                          patch(r.id, {
                            opt: {
                              ...r.opt,
                              [o.key]:
                                o.type === "number"
                                  ? Number(e.target.value)
                                  : e.target.value,
                            },
                          })
                        }
                      />
                    )}
                  </label>
                ))}
                {viewFor === r.id && (
                  <StartView
                    cfg={cfg}
                    scene={r.id}
                    view={r.view}
                    save={(view) => patch(r.id, { view })}
                  />
                )}
              </li>
            );
          })}
        </ol>
      </section>

      <section className="panel grid gap-3 p-4">
        <h2 className="text-lg font-semibold text-accent">Every screen</h2>
        <div className={s.row}>
          <input
            className={input}
            placeholder="Find a screen"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
          <button
            type="button"
            className={s.mini}
            onClick={() =>
              order([...active, ...idle.map((r) => ({ ...r, on: true }))])
            }
          >
            All on
          </button>
          <button
            type="button"
            className={s.mini}
            onClick={() => setRows(rows.map((r) => ({ ...r, on: false })))}
          >
            All off
          </button>
        </div>
        <ul className="grid gap-1.5">
          {[...active, ...idle].filter(shown).map((r) => {
            const d = SCENE_BY_ID.get(r.id)!;
            return (
              <li
                key={r.id}
                className={s.scene}
                data-off={r.on ? undefined : ""}
              >
                <Switch
                  on={r.on}
                  set={(on) =>
                    on
                      ? order([...active, { ...r, on: true }])
                      : patch(r.id, { on: false })
                  }
                  label=""
                />
                <span className={s.grow}>
                  <b>{d.name}</b>
                  <small>{d.group}</small>
                </span>
                <a
                  className={s.mini}
                  href={`/tv?scene=${r.id}&secs=600`}
                  target="_blank"
                  rel="noopener"
                >
                  View
                </a>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}

/** Frame a screen's map in the live preview, then keep that as where its motion starts. */
function StartView({
  cfg,
  scene,
  view,
  save,
}: {
  cfg: TvSettings;
  scene: string;
  view?: TvView;
  save: (v: TvView | undefined) => void;
}) {
  const [size, setSize] = useState<SizeId>("wide");
  const [ask, setAsk] = useState(0);
  const onEvent = (e: PreviewEvent) => {
    if (e.t === "view") save(e.view);
  };
  return (
    <div className={s.startView}>
      <p className="text-xs text-muted">
        Drag, pinch or scroll the map in the preview (right drag or two fingers
        tilt and turn it), then keep the view. The screen&apos;s own motion
        starts from there.
      </p>
      <SizeTabs size={size} set={setSize} />
      <TvPreview
        cfg={cfg}
        size={size}
        scene={scene}
        framing
        onEvent={onEvent}
        ask={ask}
      />
      <div className={s.row}>
        <button
          type="button"
          className={s.mini}
          onClick={() => setAsk((n) => n + 1)}
        >
          Keep this view
        </button>
        {view && (
          <button
            type="button"
            className={s.mini}
            onClick={() => save(undefined)}
          >
            Back to the built-in view
          </button>
        )}
        {view && (
          <span className="text-xs text-muted">
            Saved: zoom {view.zoom.toFixed(1)}, tilt {view.pitch}°, turn{" "}
            {view.bearing}°
          </span>
        )}
      </div>
    </div>
  );
}
