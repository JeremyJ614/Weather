import centroids from "@/lib/warnings/ugc-centroids.json";
import { FAMILY, type WarnKind } from "@/lib/warnings/combo";
import type { WarnEvent } from "./data";

const WW = "https://mesonet.agron.iastate.edu/cgi-bin/request/gis/watchwarn.py";
const UA = { "User-Agent": "SSWX Weather Center (weather.sswx.space)" };
const C = centroids as unknown as Record<string, [number, number]>;

/**
 * The county and zone warnings (winter, tropical, heat, wind, fire, flood, dust; fix list 8) issued
 * in a window, one event per NWS warning: the IEM's VTEC archive as CSV (every row a county or
 * zone of a warning), joined back into warnings and placed at the middle of their land zones.
 */
export async function zoneWarnLog(
  startIso: string,
  endIso: string,
  kinds: readonly WarnKind[],
  fresh = false,
): Promise<WarnEvent[]> {
  const family = new Map<string, { k: WarnKind; strong: boolean }>();
  for (const k of kinds) {
    const f = FAMILY[k];
    if (f)
      for (const code of f.codes)
        family.set(code, { k, strong: f.strong.includes(code) });
  }
  if (!family.size) return [];
  const r = await fetch(
    `${WW}?accept=csv&limitsig=yes&significance=W&sts=${startIso}&ets=${endIso}`,
    {
      headers: UA,
      ...(fresh
        ? { cache: "no-store" as const }
        : { next: { revalidate: 1800 } }),
      signal: AbortSignal.timeout(55000),
    },
  );
  if (!r.ok) throw new Error(`IEM ${r.status}`);
  const lines = (await r.text()).split("\n");
  const head = lines[0].split(",");
  const col = (n: string) => head.indexOf(n);
  const [iWfo, iIss, iExp, iPh, iSig, iEv, iUgc, iYr] = [
    "wfo",
    "utc_issue",
    "utc_expire",
    "phenomena",
    "significance",
    "eventid",
    "ugc",
    "vtec_year",
  ].map(col);
  if ([iWfo, iIss, iExp, iPh, iSig, iEv, iUgc].some((i) => i < 0))
    throw new Error("IEM columns changed");
  const utc = (s: string) => Date.parse(`${s.replace(" ", "T")}:00Z`);
  const seen = new Map<
    string,
    WarnEvent & { pts: Set<string>; sx: number; sy: number; n: number }
  >();
  for (let i = 1; i < lines.length; i++) {
    const p = lines[i].split(",");
    if (p.length < head.length || p[iSig] !== "W") continue;
    const fam = family.get(p[iPh]);
    if (!fam) continue;
    const at = C[p[iUgc]];
    if (!at) continue; // a marine zone or one we can't place
    const id = `${p[iWfo]}-${iYr >= 0 ? p[iYr] : ""}-${p[iPh]}-${p[iEv]}`;
    const t = utc(p[iIss]);
    const e = utc(p[iExp]);
    let w = seen.get(id);
    if (!w) {
      if (!Number.isFinite(t)) continue;
      w = {
        t,
        e: Number.isFinite(e) && e > t ? e : t + 6 * 3_600_000,
        x: 0,
        y: 0,
        k: fam.k as WarnEvent["k"],
        r: fam.strong ? 2 : 0,
        pts: new Set(),
        sx: 0,
        sy: 0,
        n: 0,
      };
      seen.set(id, w);
    } else {
      if (Number.isFinite(t) && t < w.t) w.t = t;
      if (Number.isFinite(e) && e > w.e) w.e = e;
    }
    if (w.pts.has(p[iUgc])) continue;
    w.pts.add(p[iUgc]);
    w.sx += at[0];
    w.sy += at[1];
    w.n++;
    // The state of its first zone.
    if (!w.st) w.st = p[iUgc].slice(0, 2);
  }
  return [...seen.values()]
    .map((w) => ({
      t: w.t,
      e: w.e,
      x: Math.round((w.sx / w.n) * 100) / 100,
      y: Math.round((w.sy / w.n) * 100) / 100,
      k: w.k,
      r: w.r,
      ...(w.st ? { st: w.st } : {}),
    }))
    .sort((a, b) => a.t - b.t);
}
