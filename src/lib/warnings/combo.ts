/**
 * The warning counters can count one kind or any mix (owner N5, 2026-12-15): tornado (TO), severe
 * thunderstorm (SV) and flash flood (FF), the storm based polygons, and since fix list 8 the
 * other dangerous and life threatening warnings, each a family of NWS county and zone warnings:
 * winter (WN), tropical (TP), extreme heat (HT), high wind (HW), fire weather (FW), river and areal
 * flood (FL) and dust storm (DS). Pure, so it is tested.
 */
export type WarnKind =
  "TO" | "SV" | "FF" | "WN" | "TP" | "HT" | "HW" | "FW" | "FL" | "DS";
export const WARN_KINDS: readonly WarnKind[] = [
  "TO",
  "SV",
  "FF",
  "WN",
  "TP",
  "HT",
  "HW",
  "FW",
  "FL",
  "DS",
];
/** The storm based (polygon) kinds; the rest come from county and zone warnings. */
export const POLY_KINDS: readonly WarnKind[] = ["TO", "SV", "FF"];

/** The NWS VTEC phenomena behind each zone family, and which of them count as its strong tier. */
export const FAMILY: Partial<
  Record<WarnKind, { codes: string[]; strong: string[] }>
> = {
  WN: { codes: ["WS", "BZ", "IS", "LE", "EC", "WC"], strong: ["BZ", "IS"] },
  TP: { codes: ["HU", "TR", "SS", "EW", "TY"], strong: ["HU", "EW", "TY"] },
  HT: { codes: ["EH", "XH"], strong: [] },
  HW: { codes: ["HW"], strong: [] },
  FW: { codes: ["FW"], strong: [] },
  FL: { codes: ["FA", "FL"], strong: [] },
  DS: { codes: ["DS"], strong: [] },
};

/** The kinds a counter shows, in a fixed order: the `kinds` list ("TO,SV"), else the one `kind`. */
export function asKinds(kinds: unknown, kind?: unknown): WarnKind[] {
  const raw = String(kinds ?? "")
    .toUpperCase()
    .split(",")
    .map((s) => s.trim());
  const set = WARN_KINDS.filter((k) => raw.includes(k));
  if (set.length) return set;
  const one = String(kind ?? "").toUpperCase();
  return [WARN_KINDS.find((k) => k === one) ?? "TO"];
}

export const KIND_SHORT: Record<WarnKind, string> = {
  TO: "Tornado",
  SV: "Severe Thunderstorm",
  FF: "Flash Flood",
  WN: "Winter",
  TP: "Tropical",
  HT: "Extreme Heat",
  HW: "High Wind",
  FW: "Red Flag",
  FL: "Flood",
  DS: "Dust Storm",
};

/** The video's title for a set of kinds. */
export function comboTitle(kinds: readonly WarnKind[]) {
  if (
    kinds.length === POLY_KINDS.length &&
    POLY_KINDS.every((k) => kinds.includes(k))
  )
    return "Every Warning";
  if (kinds.length > 3) return "Every Dangerous Warning";
  return `${kinds.map((k) => KIND_SHORT[k]).join(" + ")} Warnings`;
}

/** How many of the first `n` warnings (oldest first) are each kind (`kinds` sets the keys). */
export function tally(
  ev: readonly { k: WarnKind }[],
  n = ev.length,
  kinds: readonly WarnKind[] = POLY_KINDS,
) {
  const out = Object.fromEntries(kinds.map((k) => [k, 0])) as Record<
    WarnKind,
    number
  >;
  for (let i = 0; i < Math.min(n, ev.length); i++)
    out[ev[i].k] = (out[ev[i].k] ?? 0) + 1;
  return out;
}
