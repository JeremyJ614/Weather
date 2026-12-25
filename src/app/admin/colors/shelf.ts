import type { Group } from "@/lib/colors/registry";

/** What a closed group shows: its name, its colors now, and how many are the owner's own. */
export type Shelf = {
  id: string;
  label: string;
  strip: string[];
  custom: number;
};

export const shelfOf = (
  groups: Group[],
  current: Record<string, string>,
): Shelf[] =>
  groups.map((g) => ({
    id: g.id,
    label: g.label,
    strip: g.entries.map((e) => current[e.key] ?? e.def),
    custom: g.entries.filter((e) => current[e.key]).length,
  }));
