"use client";

import type { ReactNode } from "react";
import type { SceneSetting, TvSettings } from "@/lib/tv/settings";
import { SCENES, SCENE_BY_ID } from "@/features/tv/scenes";
import s from "./TvAdmin.module.css";

export const uid = () => Math.random().toString(36).slice(2, 10);
export const input =
  "min-h-10 w-full rounded-xl border border-line bg-bg px-3 text-sm text-text";

/** The full ordered screen list: the saved order first, new screens after with their defaults. */
export function rowsOf(cfg: TvSettings): SceneSetting[] {
  const tv = (id: string) =>
    SCENE_BY_ID.has(id) && !SCENE_BY_ID.get(id)?.social;
  const saved = cfg.scenes.filter((x) => tv(x.id));
  const have = new Set(saved.map((x) => x.id));
  return [
    ...saved,
    ...SCENES.filter((d) => !d.social && !have.has(d.id)).map((d) => ({
      id: d.id,
      on: !d.off,
      secs: d.secs,
    })),
  ];
}

export function Switch({
  on,
  set,
  label,
}: {
  on: boolean;
  set: (v: boolean) => void;
  label: ReactNode;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      onClick={() => set(!on)}
      className={s.switch}
    >
      <span aria-hidden className={s.knob} data-on={on ? "" : undefined} />
      <span>{label}</span>
    </button>
  );
}

export function swap<T>(a: T[], i: number, j: number): T[] {
  if (j < 0 || j >= a.length) return a;
  const b = [...a];
  [b[i], b[j]] = [b[j], b[i]];
  return b;
}
