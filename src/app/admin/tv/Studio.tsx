"use client";

import { useMemo, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Globe2,
  LayoutGrid,
  Plus,
  Trash2,
} from "lucide-react";
import {
  MAX_WIDGETS,
  SIZES,
  SLOTS,
  SLOT_BY_ID,
  SLOT_ORDER,
  WSIZES,
  placeFor,
  type SizeId,
  type SlotId,
  type TvSettings,
  type TvView,
  type WSize,
  type WidgetPos,
  type WidgetSetting,
} from "@/lib/tv/settings";
import { SCENE_BY_ID } from "@/features/tv/scenes";
import { WIDGETS } from "@/features/tv/widgets";
import type { LayoutReport } from "@/features/tv/Tv";
import { nearest } from "@/features/tv/layout";
import { TvPreview, SizeTabs, type PreviewEvent } from "./Preview";
import { Switch } from "./parts";
import { rowsOf } from "./rows";
import s from "./TvAdmin.module.css";

export type StudioMode = "widgets" | "view";
const slotName = (id?: SlotId | null) =>
  id ? (SLOT_BY_ID.get(id)?.label ?? id) : "Where you dragged it";

/**
 * Admin → Weather Center TV → Studio (Fix list #44, 3rd round, 1C and 1D). One live TV for every
 * screen and shape: step through the screens, place up to four widgets on each (tap a spot,
 * drag, or pick Small, Medium or Large), and frame each screen's start view per shape.
 */
export function Studio({
  cfg,
  set,
  scene,
  setScene,
  mode,
  setMode,
}: {
  cfg: TvSettings;
  set: (c: TvSettings) => void;
  scene: string;
  setScene: (id: string) => void;
  mode: StudioMode;
  setMode: (m: StudioMode) => void;
}) {
  const active = useMemo(() => rowsOf(cfg).filter((r) => r.on), [cfg]);
  const ids = active.map((r) => r.id);
  const at = Math.max(0, ids.indexOf(scene));
  const here = ids[at] ?? "radar";
  const def = SCENE_BY_ID.get(here);
  const [size, setSize] = useState<SizeId>("wide");
  const [shapeOnly, setShapeOnly] = useState(false);
  const [sel, setSel] = useState<string | null>(null);
  const [report, setReport] = useState<LayoutReport | null>(null);
  const [ask, setAsk] = useState(0);
  const [keepFor, setKeepFor] = useState<"shape" | "all">("shape");
  const [msg, setMsg] = useState("");

  const name = (id: string) => WIDGETS.find((d) => d.id === id)?.name ?? id;
  const shapeLabel = SIZES.find((z) => z.id === size)!.label;
  // Every widget's settings, in the owner's order (newest last).
  const list: WidgetSetting[] = useMemo(() => {
    const saved = new Map(cfg.widgets.map((w) => [w.id, w]));
    return [
      ...cfg.widgets.filter((w) => WIDGETS.some((d) => d.id === w.id)),
      ...WIDGETS.filter((d) => !saved.has(d.id)).map((d) => ({
        id: d.id,
        on: d.on,
        pos: d.pos,
      })),
    ];
  }, [cfg.widgets]);
  const put = (next: WidgetSetting, last = false) =>
    set({
      ...cfg,
      widgets: last
        ? [...list.filter((x) => x.id !== next.id), next]
        : list.map((x) => (x.id === next.id ? next : x)),
    });
  const key = shapeOnly ? `${here}@${size}` : here;
  const spotOf = (w: WidgetSetting, sc = here) =>
    w.on ? placeFor(w, sc, size) : null;
  const on = (sc: string) => list.filter((w) => spotOf(w, sc));
  const mine = on(here);
  const shown = mine.slice(0, MAX_WIDGETS);
  const full = shown.length >= MAX_WIDGETS;
  const writeHere = (w: WidgetSetting, p: WidgetPos) => {
    const per = { ...w.per, [key]: p };
    // A screen-wide edit replaces this shape's own spot, so what you see is what you set.
    if (!shapeOnly) delete per[`${here}@${size}`];
    put({ ...w, per });
  };
  const freeSlot = (skip?: string) =>
    SLOT_ORDER[size].find(
      (sl) =>
        !shown.some((o) => o.id !== skip && (spotOf(o)?.slot ?? null) === sl),
    ) ?? SLOT_ORDER[size][0];
  const slotPos = (slot: SlotId, sz: WSize = "m"): WidgetPos => {
    const sl = SLOT_BY_ID.get(slot)!;
    return { x: sl.x, y: sl.y, scale: 1, slot, size: sz };
  };

  const add = (w: WidgetSetting, every: boolean) => {
    const p = slotPos(freeSlot());
    if (every) {
      // Every screen with room; a screen already holding four keeps its four.
      const room = ids.filter(
        (sc) =>
          on(sc).some((x) => x.id === w.id) || on(sc).length < MAX_WIDGETS,
      );
      put(
        {
          ...w,
          on: true,
          pos: p,
          per: undefined,
          only: room.length === ids.length ? undefined : room,
        },
        true,
      );
      setMsg(
        room.length === ids.length
          ? `${name(w.id)} is on every screen.`
          : `${name(w.id)} is on ${room.length} screens; ${ids.length - room.length} already had four.`,
      );
    } else {
      const only = !w.on
        ? [here]
        : w.only?.length && !w.only.includes(here)
          ? [...w.only, here]
          : w.only;
      put({ ...w, on: true, only, per: { ...w.per, [key]: p } }, true);
      setMsg(`${name(w.id)} added to ${def?.name ?? "this screen"}.`);
    }
    setSel(w.id);
  };
  // Shows a widget on every screen with room, keeping its spots as they are.
  const spread = (w: WidgetSetting) => {
    const room = ids.filter(
      (sc) => on(sc).some((x) => x.id === w.id) || on(sc).length < MAX_WIDGETS,
    );
    put({ ...w, only: room.length === ids.length ? undefined : room });
    setMsg(
      room.length === ids.length
        ? `${name(w.id)} is on every screen.`
        : `${name(w.id)} is on ${room.length} screens; ${ids.length - room.length} already had four.`,
    );
  };
  const remove = (w: WidgetSetting) => {
    const per = { ...w.per };
    delete per[here];
    delete per[`${here}@${size}`];
    if (w.only?.length) {
      const only = w.only.filter((x) => x !== here);
      put(
        only.length
          ? { ...w, only, per }
          : { ...w, on: false, only: undefined, per },
      );
    } else put({ ...w, only: ids.filter((x) => x !== here), per });
    if (sel === w.id) setSel(null);
  };
  // Spots saved before set spots existed: every one moves to its closest set spot.
  const loose = list.filter(
    (w) =>
      !w.pos.slot ||
      Object.values(w.per ?? {}).some((p) => !p.hidden && !p.slot),
  );
  const snapAll = () => {
    const fix = (p: WidgetPos): WidgetPos =>
      p.slot || p.hidden ? p : { ...p, slot: nearest(p.x, p.y) };
    set({
      ...cfg,
      widgets: list.map((w) => ({
        ...w,
        pos: fix(w.pos),
        ...(w.per
          ? {
              per: Object.fromEntries(
                Object.entries(w.per).map(([k, p]) => [k, fix(p)]),
              ),
            }
          : {}),
        ...(w.sizes
          ? {
              sizes: Object.fromEntries(
                Object.entries(w.sizes).map(([k, p]) => [k, fix(p)]),
              ),
            }
          : {}),
      })),
    });
    setMsg(
      "Every widget is on a set spot. The TV moves any that would cover a screen's cards. Save the TV to keep it.",
    );
  };

  const onEvent = (e: PreviewEvent) => {
    if (e.t === "select") setSel(e.id);
    if (e.t === "layout")
      setReport(
        e.report.scene === here && e.report.size === size ? e.report : null,
      );
    if (e.t === "view") {
      const rows = rowsOf(cfg).map((r) => {
        if (r.id !== here) return r;
        if (keepFor === "shape")
          return { ...r, views: { ...r.views, [size]: e.view } };
        return { ...r, view: e.view, views: undefined };
      });
      set({ ...cfg, scenes: rows });
      setMsg(
        keepFor === "shape"
          ? `Start view kept for ${shapeLabel}. Save the TV to use it.`
          : "Start view kept for every shape. Save the TV to use it.",
      );
    }
    const w = "id" in e ? list.find((x) => x.id === e.id) : undefined;
    const cur = w && spotOf(w);
    if (!w || !cur) return;
    if (e.t === "slot")
      writeHere(w, { ...cur, ...slotPos(e.slot, cur.size ?? "m") });
    if (e.t === "pos") {
      const { slot: _slot, ...rest } = cur;
      void _slot;
      writeHere(w, { ...rest, x: e.x, y: e.y });
    }
  };

  const row = active[at];
  const ownView = row?.views?.[size];
  const view: TvView | undefined = ownView ?? row?.view;
  const custom = new Set<SizeId>(
    mode === "view"
      ? SIZES.filter((z) => row?.views?.[z.id]).map((z) => z.id)
      : SIZES.filter((z) =>
          list.some((w) =>
            Object.keys(w.per ?? {}).some((k) => k === `${here}@${z.id}`),
          ),
        ).map((z) => z.id),
  );
  const groups = [...new Set(WIDGETS.map((d) => d.group))];
  const step = (d: number) =>
    setScene(ids[(at + d + ids.length) % ids.length] ?? here);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <section className="panel grid grid-cols-[minmax(0,1fr)] gap-3 p-4">
        <div className={s.studioBar}>
          <div className={s.modes} role="tablist" aria-label="What to edit">
            <button
              type="button"
              role="tab"
              aria-selected={mode === "widgets"}
              onClick={() => setMode("widgets")}
            >
              <LayoutGrid aria-hidden /> Widgets
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === "view"}
              onClick={() => setMode("view")}
            >
              <Globe2 aria-hidden /> Start view
            </button>
          </div>
          <div className={s.stepper}>
            <button
              type="button"
              onClick={() => step(-1)}
              aria-label="Previous screen"
            >
              <ChevronLeft aria-hidden />
            </button>
            <select
              value={here}
              onChange={(e) => setScene(e.target.value)}
              aria-label="Screen"
            >
              {active.map((r, i) => (
                <option key={r.id} value={r.id}>
                  {i + 1}. {SCENE_BY_ID.get(r.id)?.name}
                  {on(r.id).length
                    ? ` · ${Math.min(on(r.id).length, MAX_WIDGETS)} widgets`
                    : ""}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => step(1)}
              aria-label="Next screen"
            >
              <ChevronRight aria-hidden />
            </button>
          </div>
        </div>
        <SizeTabs size={size} set={setSize} custom={custom} />
        <TvPreview
          cfg={cfg}
          size={size}
          scene={here}
          framing={mode === "view"}
          selected={sel}
          onEvent={onEvent}
          ask={ask}
        />
        {msg && (
          <p className={s.where} role="status">
            {msg}
          </p>
        )}
      </section>

      {mode === "view" ? (
        <section className="panel grid grid-cols-[minmax(0,1fr)] gap-3 p-4">
          {def?.map === "none" ? (
            <p className="text-sm text-muted">
              {def.name} has no map, so it has no start view. Step to a map
              screen above.
            </p>
          ) : (
            <>
              <p className="text-sm text-muted">
                Drag, pinch or scroll the map in the preview (right drag or two
                fingers tilt and turn it). Then keep the view for this shape
                only, or for every shape. The screen&apos;s own motion starts
                from there.
              </p>
              <div className={s.row}>
                <button
                  type="button"
                  className={s.big}
                  onClick={() => {
                    setKeepFor("shape");
                    setAsk((n) => n + 1);
                  }}
                >
                  <Crosshair aria-hidden /> Keep for {shapeLabel}
                </button>
                <button
                  type="button"
                  className={s.big}
                  onClick={() => {
                    setKeepFor("all");
                    setAsk((n) => n + 1);
                  }}
                >
                  <Globe2 aria-hidden /> Keep for every shape
                </button>
              </div>
              <p className={s.where}>
                {ownView
                  ? `${shapeLabel} has its own start view: zoom ${ownView.zoom.toFixed(1)}, tilt ${ownView.pitch}°, turn ${ownView.bearing}°.`
                  : view
                    ? `${shapeLabel} uses the screen's start view: zoom ${view.zoom.toFixed(1)}, tilt ${view.pitch}°, turn ${view.bearing}°.`
                    : `${shapeLabel} uses the built in view.`}
              </p>
              <div className={s.row}>
                {ownView && (
                  <button
                    type="button"
                    className={s.mini}
                    onClick={() => {
                      const views = { ...row.views };
                      delete views[size];
                      set({
                        ...cfg,
                        scenes: rowsOf(cfg).map((r) =>
                          r.id === here ? { ...r, views } : r,
                        ),
                      });
                    }}
                  >
                    Use the screen&apos;s view on {shapeLabel}
                  </button>
                )}
                {(row?.view || custom.size > 0) && (
                  <button
                    type="button"
                    className={s.mini}
                    onClick={() =>
                      set({
                        ...cfg,
                        scenes: rowsOf(cfg).map((r) =>
                          r.id === here
                            ? { ...r, view: undefined, views: undefined }
                            : r,
                        ),
                      })
                    }
                  >
                    Back to the built in view everywhere
                  </button>
                )}
              </div>
            </>
          )}
        </section>
      ) : (
        <>
          <section className="panel grid grid-cols-[minmax(0,1fr)] gap-3 p-4">
            <div className={s.row}>
              <h3 className="font-semibold text-accent">
                On {def?.name ?? "this screen"}
              </h3>
              <span className={s.count} data-full={full ? "" : undefined}>
                {Math.min(mine.length, MAX_WIDGETS)} of {MAX_WIDGETS}
              </span>
            </div>
            <p className="text-xs text-muted">
              Tap a widget in the preview, then tap a spot (green ones are
              clear) or drag it. Let go near a spot to snap onto it; anywhere
              else keeps it exactly there. If a spot is covered by the
              screen&apos;s cards or another widget, the TV moves it to the
              nearest clear spot by itself.
            </p>
            <Switch
              on={shapeOnly}
              set={setShapeOnly}
              label={`Changes on this screen apply to ${shapeLabel} only`}
            />
            {loose.length > 0 && (
              <div className={s.where}>
                {loose.length} widget{loose.length === 1 ? " sits" : "s sit"}{" "}
                where they were dragged before set spots existed, so the TV
                can&apos;t move them out of the way.{" "}
                <button type="button" className={s.mini} onClick={snapAll}>
                  Put every widget on set spots
                </button>
              </div>
            )}
            {shown.length === 0 && (
              <p className="text-sm text-muted">
                No widgets on this screen. Add one below.
              </p>
            )}
            {mine.map((w, i) => {
              const p = spotOf(w)!;
              const r = report?.spots[w.id];
              const dropped = i >= MAX_WIDGETS;
              return (
                <div
                  key={w.id}
                  className={s.wrow}
                  data-sel={sel === w.id ? "" : undefined}
                  onClick={() => setSel(w.id)}
                >
                  <div className={s.row}>
                    <b className={s.grow}>
                      {name(w.id)}
                      <small>
                        {dropped
                          ? "Not shown: this screen already has four"
                          : r?.want && r.got && r.want !== r.got
                            ? `Moved to ${slotName(r.got)}: ${slotName(r.want)} is covered here`
                            : slotName(p.slot)}
                      </small>
                    </b>
                    <button
                      type="button"
                      className={s.mini}
                      onClick={(e) => {
                        e.stopPropagation();
                        remove(w);
                      }}
                      aria-label={`Remove ${name(w.id)} from this screen`}
                    >
                      <Trash2 className="size-3.5" aria-hidden />
                    </button>
                  </div>
                  <div className={s.row}>
                    <div className={s.seg} role="group" aria-label="Size">
                      {WSIZES.map((z) => (
                        <button
                          key={z.id}
                          type="button"
                          aria-pressed={
                            (p.size ?? (p.scale === 1 ? "m" : null)) === z.id
                          }
                          onClick={() =>
                            writeHere(w, { ...p, size: z.id, scale: z.scale })
                          }
                        >
                          {z.label}
                        </button>
                      ))}
                    </div>
                    <select
                      className={s.slotPick}
                      value={p.slot ?? ""}
                      aria-label="Spot"
                      onChange={(e) =>
                        e.target.value &&
                        writeHere(w, {
                          ...p,
                          ...slotPos(e.target.value as SlotId, p.size ?? "m"),
                        })
                      }
                    >
                      {!p.slot && (
                        <option value="">Where you dragged it</option>
                      )}
                      {SLOTS.map((sl) => (
                        <option key={sl.id} value={sl.id}>
                          {sl.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className={s.row}>
                    <button
                      type="button"
                      className={s.mini}
                      onClick={() => {
                        put({ ...w, pos: p, per: undefined });
                        setMsg(
                          `${name(w.id)} now uses this spot and size on every screen it shows on.`,
                        );
                      }}
                    >
                      Same spot and size on every screen
                    </button>
                    {w.only?.length ? (
                      <button
                        type="button"
                        className={s.mini}
                        onClick={() => spread(w)}
                      >
                        Show on every screen
                      </button>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </section>

          <section className="panel grid grid-cols-[minmax(0,1fr)] gap-3 p-4">
            <h3 className="font-semibold text-accent">Add a widget</h3>
            {full && (
              <p className="text-sm text-muted">
                This screen has four, the most a screen shows. Remove one to add
                another here; Every screen still adds to screens with room.
              </p>
            )}
            {groups.map((g) => (
              <div key={g} className="grid gap-1.5">
                <span className={s.groupLabel}>{g}</span>
                <div className={s.addGrid}>
                  {list
                    .filter(
                      (w) =>
                        WIDGETS.find((d) => d.id === w.id)?.group === g &&
                        !mine.includes(w),
                    )
                    .map((w) => (
                      <div key={w.id} className={s.addCard}>
                        <b>{name(w.id)}</b>
                        <div className={s.row}>
                          <button
                            type="button"
                            className={s.mini}
                            disabled={full}
                            onClick={() => add(w, false)}
                          >
                            <Plus className="size-3.5" aria-hidden /> Here
                          </button>
                          <button
                            type="button"
                            className={s.mini}
                            onClick={() => add(w, true)}
                          >
                            Every screen
                          </button>
                        </div>
                      </div>
                    ))}
                </div>
              </div>
            ))}
          </section>
        </>
      )}
    </div>
  );
}
