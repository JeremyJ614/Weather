/** GIBS time domains (Satellite Studio frames). */
export const STEP = 600_000;

/** "2026-11-30/2026-11-30T03:40:00Z/PT10M,…" → every 10-minute time inside those periods. */
export function expand(domain: string, from: number, to: number): string[] {
  const out: number[] = [];
  for (const part of domain.split(",")) {
    const [a, b] = part.split("/");
    const s = Date.parse(a.length === 10 ? `${a}T00:00:00Z` : a);
    const e = Date.parse(b ?? a);
    if (!Number.isFinite(s) || !Number.isFinite(e)) continue;
    for (let t = Math.max(s, from); t <= Math.min(e, to); t += STEP)
      out.push(t);
  }
  return [...new Set(out)]
    .sort((x, y) => x - y)
    .map((t) => new Date(t).toISOString().replace(".000Z", "Z"));
}
