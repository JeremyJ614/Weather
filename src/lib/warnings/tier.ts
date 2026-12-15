/**
 * Tier 0 = base warning; 1 = considerable / observed tornado; 2 = destructive or PDS;
 * 3 = tornado or flash flood emergency.
 */
export function warnTier(p: Record<string, unknown>): number {
  if (p.is_emergency || p.max_is_emergency) return 3;
  const tag = String(
    p.max_damagetag ?? p.damagetag ?? p.floodtag_damage ?? "",
  ).toUpperCase();
  if (
    p.is_pds ||
    p.max_is_pds ||
    tag === "DESTRUCTIVE" ||
    tag === "CATASTROPHIC"
  )
    return 2;
  if (
    tag === "CONSIDERABLE" ||
    String(p.tornadotag ?? "").toUpperCase() === "OBSERVED"
  )
    return 1;
  return 0;
}
