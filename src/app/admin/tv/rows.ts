import type { SceneSetting, TvSettings } from "@/lib/tv/settings";
import { SCENES, SCENE_BY_ID } from "@/features/tv/scenes";

// Apart from parts.tsx so the admin page's first load skips the whole screen list.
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
