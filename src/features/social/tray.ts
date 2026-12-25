import type { FitId } from "@/lib/tv/fits";
import type { Recipe } from "@/lib/social/recipe";
import { ask, store, within } from "./box";
import type { Kind } from "./size";

/**
 * What was made on this device, kept a day (upgrade 12.1): a phone often closes a browser tab the
 * moment another app opens, and a finished post has to still be there on the way back.
 */
export type Out = {
  id: string;
  at: number;
  url: string;
  file: File;
  kind: Kind;
  w: number;
  h: number;
  label: string;
  fit: FitId;
  pack?: string;
  cover?: boolean;
};
const DAY = 24 * 3_600_000;
export const MOST = 16;

export const keepOut = (o: Out) =>
  within((db) => ask(store(db, "files", true).put({ ...o, url: "" })));
export const dropOut = (id: string) =>
  within((db) => ask(store(db, "files", true).delete(id)));
/** Everything still kept, newest first; older than a day goes. */
export const keptOuts = () =>
  within(async (db) => {
    const all = await ask(
      store(db, "files").getAll() as IDBRequest<Omit<Out, "url">[]>,
    );
    const now = Date.now();
    all.sort((a, b) => b.at - a.at);
    const live = all.filter((o, i) => now - o.at < DAY && i < MOST);
    for (const o of all)
      if (!live.includes(o)) await ask(store(db, "files", true).delete(o.id));
    return live.map((o): Out => ({ ...o, url: URL.createObjectURL(o.file) }));
  });

/** One post made with "Posting pack": its words, and which files belong to it. */
export type PackRec = {
  id: string;
  at: number;
  title: string;
  caption: string;
  recipe: Recipe;
  items: { id: string; fit: FitId; cover?: { title: string; kick: string } }[];
};
/** A new post: its cover (when it has one) and its shapes, the one on the stage first. */
export const newPack = (
  title: string,
  caption: string,
  recipe: Recipe,
  cover: { title: string; kick: string },
): PackRec => {
  const fits = [
    recipe.fit,
    ...recipe.pack.filter((f) => f !== recipe.fit),
  ].filter((f) => recipe.pack.includes(f));
  return {
    id: crypto.randomUUID(),
    at: Date.now(),
    title,
    caption,
    recipe,
    items: [
      ...(recipe.cover
        ? [{ id: crypto.randomUUID(), fit: recipe.fit, cover }]
        : []),
      ...fits.map((fit) => ({ id: crypto.randomUUID(), fit })),
    ],
  };
};
const KEY = "sswx.social.packs";
export const packs = (): PackRec[] => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "[]") as PackRec[];
    return v.filter((p) => Date.now() - p.at < 2 * DAY);
  } catch {
    return [];
  }
};
export const savePacks = (all: PackRec[]) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(all.slice(0, 8)));
  } catch {
    /* a full store only means the words aren't there after a reload */
  }
};
