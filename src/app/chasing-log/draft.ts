import type { RouteStop } from "@/features/replay/import/route";

/** A route being drawn, kept on this phone so a long one is never lost halfway. */
export type Draft = { date: string; roads: boolean; stops: RouteStop[] };
const KEY = "sswx-route-draft";

export function readDraft(): Draft | null {
  try {
    const d = JSON.parse(localStorage.getItem(KEY) ?? "null") as Draft | null;
    return d && Array.isArray(d.stops) && d.stops.length ? d : null;
  } catch {
    return null;
  }
}
export function saveDraft(d: Draft) {
  try {
    if (d.stops.length) localStorage.setItem(KEY, JSON.stringify(d));
    else localStorage.removeItem(KEY);
  } catch {
    // Storage full or blocked: the route still works, it just isn't kept.
  }
}
export const clearDraft = () => saveDraft({ date: "", roads: true, stops: [] });
