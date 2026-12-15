/**
 * The warning counters can count one kind or any mix (owner N5, 2026-12-15): tornado (TO), severe
 * thunderstorm (SV) and flash flood (FF). Pure, so it is tested.
 */
export type WarnKind = "TO" | "SV" | "FF";
export const WARN_KINDS: readonly WarnKind[] = ["TO", "SV", "FF"];

/** The kinds a counter shows, in a fixed order: the `kinds` list ("TO,SV"), else the one `kind`. */
export function asKinds(kinds: unknown, kind?: unknown): WarnKind[] {
  const raw = String(kinds ?? "")
    .toUpperCase()
    .split(",")
    .map((s) => s.trim());
  const set = WARN_KINDS.filter((k) => raw.includes(k));
  if (set.length) return set;
  return [kind === "SV" ? "SV" : kind === "FF" ? "FF" : "TO"];
}

const SHORT: Record<WarnKind, string> = {
  TO: "Tornado",
  SV: "Severe Thunderstorm",
  FF: "Flash Flood",
};

/** The video's title for a set of kinds. */
export function comboTitle(kinds: readonly WarnKind[]) {
  if (kinds.length === WARN_KINDS.length) return "Every Warning";
  return `${kinds.map((k) => SHORT[k]).join(" + ")} Warnings`;
}

/** How many of the first `n` warnings (oldest first) are each kind. */
export function tally(ev: readonly { k: WarnKind }[], n = ev.length) {
  const out: Record<WarnKind, number> = { TO: 0, SV: 0, FF: 0 };
  for (let i = 0; i < Math.min(n, ev.length); i++) out[ev[i].k]++;
  return out;
}
