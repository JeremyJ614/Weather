/**
 * The owner's design switches (upgrade list, 2026-12-23): when a new look replaces an old one, the
 * old one stays here, one tap away in Admin → Designs. A design's first choice is what the app
 * shows until the owner picks another, unless `start` names a different one.
 */
export type DesignChoice = { id: string; name: string; note: string };
export type Design = {
  id: string;
  /** What it changes, and where it is in the app. */
  name: string;
  where: string;
  href?: string;
  choices: DesignChoice[];
  start?: string;
};

export const DESIGNS = [
  {
    id: "badges",
    name: "Badges",
    where: "My Profile, sign in and every badge list",
    href: "/profile",
    choices: [
      {
        id: "globes",
        name: "Storm in Glass",
        note: "Every badge is a snow globe with its own little storm, under the real weather it was earned in. Tap one to see it move.",
      },
      {
        id: "plates",
        name: "Award plates",
        note: "The gunmetal plates with a medallion from before.",
      },
    ],
  },
  {
    id: "map-share",
    name: "Radar and Model Runs: share and download",
    where: "Under the map on Radar & Model Runs",
    href: "/radar-model-runs",
    choices: [
      {
        id: "broadcast",
        name: "Broadcast",
        note: "The map you're looking at, full bleed, with a TV-style title, clock, timeline, key and readings. Post, Story or Wide, at three speeds.",
      },
      {
        id: "classic",
        name: "Classic",
        note: "The framed card from before, always 4:5.",
      },
    ],
  },
] as const satisfies readonly Design[];

export type DesignId = (typeof DESIGNS)[number]["id"];
/** The owner's picks that differ from the start; anything missing is the start. */
export type Designs = Record<string, string>;

const LIST: readonly Design[] = DESIGNS;
export const designById = (id: string) => LIST.find((d) => d.id === id);
export const startOf = (d: Design) => d.start ?? d.choices[0].id;

/** Keeps only designs and choices that exist. */
export function cleanDesigns(raw: unknown): Designs {
  const v = (raw ?? {}) as Record<string, unknown>;
  const out: Designs = {};
  for (const d of LIST)
    if (d.choices.some((c) => c.id === v[d.id])) out[d.id] = String(v[d.id]);
  return out;
}

/** The choice in use. */
export function designIn(picks: Designs, id: DesignId): string {
  return picks[id] ?? startOf(designById(id)!);
}
