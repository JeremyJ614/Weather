"use client";

import { STYLE_META } from "@/features/map/styles/meta";
import { useActionState, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { Button } from "@/components/ui/Button";
import {
  MAP_PAGES,
  NATIONAL_PAGES,
  REPLAY_BASES,
  type MapSettings,
} from "@/lib/map/settings";
import { STYLE_LABELS } from "@/features/replay/map/styles";
import { STYLE_IDS, type StyleId } from "@/features/map/styles/types";
import { saveMaps } from "./actions";

const WeatherMap = dynamic(
  () => import("@/features/map/WeatherMap").then((m) => m.WeatherMap),
  { ssr: false },
);

const select =
  "min-h-10 w-full rounded-xl border border-line bg-bg px-3 text-sm text-text";
const COLOR_GROUP: Partial<Record<StyleId, string>> = {
  "vip-gold": "Map · VIP Gold",
  "golden-slate": "Map · Golden Slate",
  "data-glass": "Map · Data Glass",
  "satellite-3d": "Map · Satellite",
  "satellite-night": "Map · Satellite",
  "dot-matrix": "Map · Dot Matrix",
  "night-lights": "Map · Night Lights",
  goes: "Map · GOES-19 satellite",
  "storm-gray": "Map · Storm Gray",
  titanium: "Map · Titanium",
  "true-earth": "Map · True Earth",
  "paper-relief": "Map · Paper Relief",
  "golden-hour": "Map · Golden Hour",
};

export function MapsForm({ settings }: { settings: MapSettings }) {
  const [state, action, pending] = useActionState(saveMaps, null);
  const [def, setDef] = useState<StyleId>(settings.default);
  return (
    <form action={action} className="grid gap-5">
      <section className="panel grid gap-3 p-4">
        <h2 className="text-lg font-semibold text-accent">App default map</h2>
        <label className="grid gap-1 text-sm">
          <span className="text-muted">Every map starts with this one</span>
          <select
            name="default"
            value={def}
            onChange={(e) => setDef(e.target.value as StyleId)}
            className={select}
          >
            {STYLE_IDS.map((id) => (
              <option key={id} value={id}>
                {STYLE_META[id].label}
              </option>
            ))}
          </select>
        </label>
        <p className="text-xs text-muted">{STYLE_META[def].desc}</p>
        <WeatherMap
          center={[-96.8, 38.2]}
          zoom={2.6}
          label={`${STYLE_META[def].label} preview`}
          className="h-64"
          style={def}
          actions={false}
          page="admin-preview"
        />
      </section>

      <section className="panel grid gap-3 p-4">
        <h2 className="text-lg font-semibold text-accent">A map per page</h2>
        <p className="text-xs text-muted">
          &ldquo;Use default&rdquo; follows the app default above.
        </p>
        {MAP_PAGES.map((p) => (
          <label
            key={p.id}
            className="grid grid-cols-[minmax(0,1fr)_minmax(0,11rem)] items-center gap-3 text-sm"
          >
            <span>{p.label}</span>
            <select
              name={`page:${p.id}`}
              defaultValue={settings.pages[p.id] ?? "default"}
              className={select}
            >
              <option value="default">Use default</option>
              {STYLE_IDS.map((id) => (
                <option key={id} value={id}>
                  {STYLE_META[id].label}
                </option>
              ))}
            </select>
          </label>
        ))}
        {/* Never "reset": a control by that name hides the form's own reset(), which React calls. */}
        <Button type="submit" name="clear" value="1" disabled={pending}>
          Reset every page to the default
        </Button>
      </section>

      <section className="panel grid gap-3 p-4">
        <h2 className="text-lg font-semibold text-accent">National maps</h2>
        <p className="text-xs text-muted">
          The US maps on these pages show the flat US map or sit on a basemap.
          Viewers no longer choose; every viewer sees what you set here.
        </p>
        {[{ id: "*", label: "Every national map" }, ...NATIONAL_PAGES].map(
          (p) => (
            <label
              key={p.id}
              className="grid grid-cols-[minmax(0,1fr)_minmax(0,11rem)] items-center gap-3 text-sm"
            >
              <span className={p.id === "*" ? "font-semibold" : ""}>
                {p.label}
              </span>
              <select
                name={`national:${p.id}`}
                defaultValue={
                  settings.national?.[p.id] ??
                  (p.id === "*" ? "flat" : "default")
                }
                className={select}
              >
                {p.id !== "*" && (
                  <option value="default">Use every national map</option>
                )}
                <option value="flat">Flat US map</option>
                {STYLE_IDS.map((id) => (
                  <option key={id} value={id}>
                    {STYLE_META[id].label}
                  </option>
                ))}
              </select>
            </label>
          ),
        )}
      </section>

      <section className="panel grid gap-3 p-4">
        <h2 className="text-lg font-semibold text-accent">Storm Replay maps</h2>
        <label className="grid grid-cols-[minmax(0,1fr)_minmax(0,11rem)] items-center gap-3 text-sm">
          <span>Chasing Log and tornado archive replays</span>
          <select
            name="replay"
            defaultValue={settings.replay ?? "dark"}
            className={select}
          >
            {REPLAY_BASES.map((id) => (
              <option key={id} value={id}>
                {STYLE_LABELS[id]}
              </option>
            ))}
          </select>
        </label>
      </section>

      <section className="panel grid gap-3 p-4">
        <h2 className="text-lg font-semibold text-accent">Colors and theme</h2>
        <p className="text-xs text-muted">
          A map that follows the theme uses the active theme&apos;s accent for
          its glow, coast and highlights. Edit any map&apos;s colors in{" "}
          <Link href="/admin/colors" className="text-accent underline">
            Map &amp; data colors
          </Link>
          .
        </p>
        {STYLE_IDS.map((id) => (
          <label key={id} className="flex min-h-10 items-center gap-3 text-sm">
            <input
              type="checkbox"
              name={`accent:${id}`}
              defaultChecked={!!settings.accent[id]}
              className="size-4"
            />
            <span className="grid">
              <span>{STYLE_META[id].label} follows the theme accent</span>
              {COLOR_GROUP[id] && (
                <span className="text-xs text-muted">
                  Colors: {COLOR_GROUP[id]}
                </span>
              )}
            </span>
          </label>
        ))}
      </section>

      <Button type="submit" variant="primary" disabled={pending}>
        {pending ? "Saving…" : "Save maps"}
      </Button>
      {state?.ok && <p className="text-sm text-accent">{state.ok}</p>}
      {state?.error && <p className="text-sm text-red-400">{state.error}</p>}
    </form>
  );
}
