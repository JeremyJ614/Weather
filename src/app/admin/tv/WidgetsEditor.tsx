"use client";

import { useMemo, useState } from "react";
import {
  SIZES,
  placeFor,
  type SizeId,
  type TvSettings,
  type WidgetPos,
  type WidgetSetting,
} from "@/lib/tv/settings";
import { SCENE_BY_ID } from "@/features/tv/scenes";
import { WIDGETS } from "@/features/tv/widgets";
import { TvPreview, SizeTabs, type PreviewEvent } from "./Preview";
import { Switch, input, rowsOf } from "./parts";
import s from "./TvAdmin.module.css";

/**
 * Admin → Weather Center TV → Widgets. The preview is the real TV: drag a widget right on it.
 * A move applies to every screen and shape unless "Just this screen" or "Just this shape" is on,
 * and each widget shows on every screen or on the screens ticked in its list.
 */
export function WidgetsEditor({
  cfg,
  set,
}: {
  cfg: TvSettings;
  set: (c: TvSettings) => void;
}) {
  const active = useMemo(() => rowsOf(cfg).filter((r) => r.on), [cfg]);
  const [scene, setScene] = useState(active[0]?.id ?? "radar");
  const [size, setSize] = useState<SizeId>("wide");
  const [oneScreen, setOneScreen] = useState(false);
  const [oneSize, setOneSize] = useState(false);
  const [sel, setSel] = useState<string | null>(null);
  const [onlyOpen, setOnlyOpen] = useState<string | null>(null);

  const list: WidgetSetting[] = WIDGETS.map(
    (w) =>
      cfg.widgets.find((x) => x.id === w.id) ?? {
        id: w.id,
        on: w.on,
        pos: w.pos,
      },
  );
  const put = (next: WidgetSetting) =>
    set({ ...cfg, widgets: list.map((x) => (x.id === next.id ? next : x)) });

  // Where an edit goes, from the two "just this" switches.
  const key = oneScreen ? (oneSize ? `${scene}@${size}` : scene) : null;
  const target = oneScreen ? "screen" : oneSize ? "size" : "all";
  const spotOf = (w: WidgetSetting): WidgetPos =>
    placeFor({ ...w, only: undefined }, scene, size) ??
    (key ? w.per?.[key] : undefined) ??
    w.pos;
  const write = (w: WidgetSetting, p: WidgetPos): WidgetSetting =>
    key
      ? { ...w, per: { ...w.per, [key]: p } }
      : oneSize
        ? { ...w, sizes: { ...w.sizes, [size]: p } }
        : { ...w, pos: p };
  const ownHere = (w: WidgetSetting) =>
    key ? !!w.per?.[key] : oneSize ? !!w.sizes?.[size] : false;
  const reset = (w: WidgetSetting) => {
    if (key) {
      const per = { ...w.per };
      delete per[key];
      put({ ...w, per });
    } else if (oneSize) {
      const sizes = { ...w.sizes };
      delete sizes[size];
      put({ ...w, sizes });
    }
  };

  const onEvent = (e: PreviewEvent) => {
    if (e.t === "select") setSel(e.id);
    if (e.t === "pos") {
      const w = list.find((x) => x.id === e.id);
      if (w) put(write(w, { ...spotOf(w), x: e.x, y: e.y }));
    }
  };

  const custom = new Set<SizeId>(
    SIZES.filter((z) =>
      list.some(
        (w) =>
          w.sizes?.[z.id] ||
          Object.keys(w.per ?? {}).some((k) => k.endsWith(`@${z.id}`)),
      ),
    ).map((z) => z.id),
  );
  const shapeLabel = SIZES.find((z) => z.id === size)!.label;
  const screenName = SCENE_BY_ID.get(scene)?.name ?? scene;

  return (
    <div className="grid gap-4">
      <section className="panel grid gap-3 p-4">
        <p className="text-sm text-muted">
          This is the real TV. Drag any widget on it; it lands in exactly that
          spot on every TV of this shape (homepage, /tv and full screen
          included). Turn on a shape&apos;s own spots to move widgets
          differently on phones, tablets or televisions.
        </p>
        <SizeTabs size={size} set={setSize} custom={custom} />
        <label className="grid gap-1 text-xs text-muted">
          Screen in the preview
          <select
            className={input}
            value={scene}
            onChange={(e) => setScene(e.target.value)}
          >
            {active.map((r, i) => (
              <option key={r.id} value={r.id}>
                {i + 1}. {SCENE_BY_ID.get(r.id)?.name}
              </option>
            ))}
          </select>
        </label>
        <TvPreview
          cfg={cfg}
          size={size}
          scene={scene}
          selected={sel}
          onEvent={onEvent}
        />
        <div className={s.row}>
          <Switch
            on={oneSize}
            set={setOneSize}
            label={`Move for this shape only (${shapeLabel})`}
          />
          <Switch
            on={oneScreen}
            set={setOneScreen}
            label={`Move for this screen only (${screenName})`}
          />
        </div>
        <p className={s.where}>
          Moves and sizes now apply to:{" "}
          {target === "all"
            ? "every screen, every shape"
            : target === "size"
              ? `every screen on ${shapeLabel}`
              : oneSize
                ? `${screenName} on ${shapeLabel}`
                : `${screenName}, every shape`}
        </p>
      </section>

      <section className="panel grid gap-3 p-4">
        {list.map((w) => {
          const def = WIDGETS.find((x) => x.id === w.id)!;
          const p = spotOf(w);
          const only = w.only ?? [];
          return (
            <div
              key={w.id}
              className={s.item}
              data-sel={sel === w.id ? "" : undefined}
              onClick={() => setSel(w.id)}
            >
              <div className={s.row}>
                <Switch
                  on={w.on}
                  set={(on) => put({ ...w, on })}
                  label={<b>{def.name}</b>}
                />
                <span className="text-xs text-muted">{def.group}</span>
              </div>
              {w.on && (
                <>
                  <div className={s.row}>
                    <label className="flex min-h-9 items-center gap-2 text-sm">
                      <input
                        type="radio"
                        checked={!only.length}
                        onChange={() => {
                          put({ ...w, only: undefined });
                          setOnlyOpen(null);
                        }}
                      />
                      All screens
                    </label>
                    <label className="flex min-h-9 items-center gap-2 text-sm">
                      <input
                        type="radio"
                        checked={!!only.length || onlyOpen === w.id}
                        onChange={() => setOnlyOpen(w.id)}
                      />
                      Select screens
                      {only.length ? ` (${only.length})` : ""}
                    </label>
                  </div>
                  {(onlyOpen === w.id || (only.length > 0 && sel === w.id)) && (
                    <div className="grid gap-2">
                      <div className={s.row}>
                        <button
                          type="button"
                          className={s.mini}
                          onClick={() =>
                            put({ ...w, only: active.map((r) => r.id) })
                          }
                        >
                          Tick all
                        </button>
                        <button
                          type="button"
                          className={s.mini}
                          onClick={() => put({ ...w, only: [scene] })}
                        >
                          Only the one in the preview
                        </button>
                      </div>
                      <div className={s.checks}>
                        {active.map((r) => (
                          <label key={r.id}>
                            <input
                              type="checkbox"
                              checked={only.includes(r.id)}
                              onChange={(e) => {
                                const next = e.target.checked
                                  ? [...only, r.id]
                                  : only.filter((x) => x !== r.id);
                                put({
                                  ...w,
                                  only: next.length ? next : undefined,
                                });
                              }}
                            />
                            {SCENE_BY_ID.get(r.id)?.name}
                          </label>
                        ))}
                      </div>
                    </div>
                  )}
                  <div className={s.row}>
                    <label className="grid flex-1 gap-1 text-xs text-muted">
                      Size {Math.round(p.scale * 100)}%
                      <input
                        type="range"
                        min={0.4}
                        max={2.5}
                        step={0.05}
                        value={p.scale}
                        onChange={(e) =>
                          put(write(w, { ...p, scale: Number(e.target.value) }))
                        }
                      />
                    </label>
                    {target !== "all" && ownHere(w) && (
                      <button
                        type="button"
                        className={s.mini}
                        onClick={() => reset(w)}
                      >
                        Use the usual spot here
                      </button>
                    )}
                  </div>
                </>
              )}
            </div>
          );
        })}
      </section>
    </div>
  );
}
