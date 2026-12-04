/**
 * Admin → Subtab names (Fix it List #44, item 9): the owner's own names for any page's subtabs,
 * keyed "<page path>#<tab id>" ("/radar-model-runs#r-radar"). Stored in app_config "ui_labels".
 */
export type UiLabels = { tabs: Record<string, string> };
export const UI_LABELS_TAG = "ui-labels";
export const RENAME_MODE_KEY = "sswx-rename-tabs";

const KEY = /^\/[a-z0-9/-]{0,80}#[A-Za-z0-9:_-]{1,60}$/;
export const cleanName = (v: unknown) =>
  typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, 40) : "";
export const isTabKey = (k: string) => KEY.test(k);

export function cleanLabels(raw: unknown): UiLabels {
  const r = ((raw as { tabs?: unknown })?.tabs ?? {}) as Record<
    string,
    unknown
  >;
  const tabs: Record<string, string> = {};
  for (const [k, v] of Object.entries(r)) {
    const n = cleanName(v);
    if (isTabKey(k) && n) tabs[k] = n;
  }
  return { tabs };
}
