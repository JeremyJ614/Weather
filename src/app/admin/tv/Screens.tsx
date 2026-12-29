"use client";

import { PlaceFind } from "@/features/location/PlaceFind";
import { useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { GripVertical, LayoutGrid, Move, X } from "lucide-react";
import {
  HOME_WORDS,
  type SceneSetting,
  type TvSettings,
} from "@/lib/tv/settings";
import { SCENE_BY_ID } from "@/features/tv/scenes";
import { Switch, input } from "./parts";
import { rowsOf } from "./rows";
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
  openStudio,
}: {
  cfg: TvSettings;
  set: (c: TvSettings) => void;
  /** Opens this screen in the Studio (widgets or start view). */
  openStudio: (scene: string, mode: "widgets" | "view") => void;
}) {
  const rows = useMemo(() => rowsOf(cfg), [cfg]);
  const active = rows.filter((r) => r.on);
  const idle = rows.filter((r) => !r.on);
  const [filter, setFilter] = useState("");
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
            on={cfg.homeTv !== false}
            set={(on) => {
              const { homeTv: _, ...rest } = cfg;
              void _;
              set(on ? rest : { ...rest, homeTv: false });
            }}
            label="Show the Weather Center TV on the homepage"
          />
        </div>
        <div className={s.row}>
          <Switch
            on={cfg.homePano !== false}
            set={(on) => {
              const { homePano: _, ...rest } = cfg;
              void _;
              set(on ? rest : { ...rest, homePano: false });
            }}
            label="Show the Panorama on the homepage"
          />
        </div>
        <label className="grid gap-1 text-xs text-muted">
          Big weather words on the homepage:{" "}
          {cfg.homeWords ?? HOME_WORDS.normal} px at the most
          <input
            type="range"
            min={HOME_WORDS.min}
            max={HOME_WORDS.max}
            step={2}
            value={cfg.homeWords ?? HOME_WORDS.normal}
            onChange={(e) => set({ ...cfg, homeWords: Number(e.target.value) })}
          />
        </label>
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
                    {r.view || r.views ? " · start view set" : ""}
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
                    onClick={() => openStudio(r.id, "view")}
                  >
                    <Move className="size-3.5" aria-hidden /> Start view
                  </button>
                )}
                <button
                  type="button"
                  className={s.mini}
                  onClick={() => openStudio(r.id, "widgets")}
                >
                  <LayoutGrid className="size-3.5" aria-hidden /> Widgets
                </button>
                <button
                  type="button"
                  className={s.mini}
                  onClick={() => patch(r.id, { on: false })}
                  aria-label={`Stop playing ${d.name}`}
                >
                  <X className="size-3.5" aria-hidden />
                </button>
                {d.opts?.some((o) => o.key === "lat") &&
                  d.opts.some((o) => o.key === "lon") && (
                    <PlaceFind
                      className={s.opt}
                      inputClass={input}
                      pick={(p) =>
                        patch(r.id, {
                          opt: {
                            ...r.opt,
                            lat: p.lat,
                            lon: p.lon,
                            ...(d.opts?.some((o) => o.key === "label")
                              ? { label: p.label }
                              : {}),
                            ...(d.opts?.some((o) => o.key === "name")
                              ? { name: p.label }
                              : {}),
                            ...(d.opts?.some((o) => o.key === "where")
                              ? { where: "place" }
                              : {}),
                          },
                        })
                      }
                    />
                  )}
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
