import "server-only";
import { parseShips, riLevel, riWhy, envScore, type Ships } from "./ri";

/** Rapid Intensification (W2-22): the newest SHIPS guidance for every active storm. */
const STEXT = "https://ftp.nhc.noaa.gov/atcf/stext/";
const UA = { "User-Agent": "StormSync Weather (weather.sswx.space)" };

async function listing(): Promise<string[]> {
  const r = await fetch(STEXT, {
    headers: UA,
    next: { revalidate: 600 },
    signal: AbortSignal.timeout(15000),
  });
  if (!r.ok) throw new Error(`NHC ${r.status}`);
  return [
    ...new Set(
      (await r.text()).match(/\d{8}(AL|EP|CP)\d{4}_ships\.txt/g) ?? [],
    ),
  ];
}
const timeOf = (f: string) =>
  Date.UTC(
    2000 + +f.slice(0, 2),
    +f.slice(2, 4) - 1,
    +f.slice(4, 6),
    +f.slice(6, 8),
  );

async function load(f: string): Promise<Ships | null> {
  const r = await fetch(STEXT + f, {
    headers: UA,
    next: { revalidate: 3600 },
    signal: AbortSignal.timeout(15000),
  });
  return r.ok ? parseShips(await r.text(), f) : null;
}

export async function riNow(example: boolean) {
  const files = await listing();
  // Newest file per storm (basin + number + year).
  const latest = new Map<string, string>();
  for (const f of files) {
    const k = f.slice(8, 14);
    if (!latest.has(k) || timeOf(f) > timeOf(latest.get(k)!)) latest.set(k, f);
  }
  const now = Date.now();
  let pick = [...latest.values()].filter(
    (f) => now - timeOf(f) < 18 * 3600_000,
  );
  let isExample = false;
  if (!pick.length && example) {
    // The latest named storm (not an invest, numbers 90 to 99) for the example.
    const named = [...latest.values()]
      .filter((f) => +f.slice(10, 12) < 90)
      .sort((a, b) => timeOf(b) - timeOf(a));
    // Its most intense moment makes the clearest example.
    const k = named[0]?.slice(8, 14);
    const all = files
      .filter((f) => f.slice(8, 14) === k)
      .sort((a, b) => timeOf(a) - timeOf(b));
    pick = all.length
      ? [all[Math.max(0, all.length - 1 - Math.floor(all.length / 2))]]
      : [];
    isExample = true;
  }
  const storms = (await Promise.all(pick.map(load))).filter(
    (s): s is Ships => !!s,
  );
  return {
    at: new Date().toISOString(),
    example: isExample,
    storms: storms
      .sort((a, b) => b.kt - a.kt)
      .map((s) => ({
        ...s,
        ...riLevel(s),
        why: riWhy(s),
        env: s.steps.map(envScore),
      })),
  };
}
export type RiNow = Awaited<ReturnType<typeof riNow>>;
