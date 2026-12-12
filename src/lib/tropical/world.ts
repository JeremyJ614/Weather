import "server-only";
import { supabaseAdmin } from "@/lib/supabase/admin";
import {
  LOOK_AT,
  RAL,
  isActive,
  mergeWorld,
  listDecks,
  parseBdeck,
  seasonYears,
  toWorldStorm,
} from "./bestworld";
import {
  JTWC,
  currentWarnings,
  parseTcw,
  warningCodes,
  type WorldBasin,
  type WorldStorm,
} from "./jtwc";

/**
 * Every tropical cyclone outside NHC's basins (West Pacific, North Indian Ocean, Southern
 * Hemisphere), shared by the Tropical Outlook, Earth Watch and the TV so all show the same
 * storms. A2, 2026-12-08: this used to be JTWC's warning feed alone, so one bad answer from
 * that server emptied the list. Now three layers, each used only when the one above fails or
 * leaves something out:
 *   1. JTWC's warnings (forecast track, text, graphic);
 *   2. JTWC's best-track files from NCAR's mirror (position and wind, no forecast), which add
 *      any hurricane/typhoon-strength storm the warnings miss, or stand in for them;
 *   3. the last list that worked, kept up to 12 hours.
 */
export type WorldResult = {
  storms: WorldStorm[];
  /** "live": JTWC warnings answered; "backup": best tracks only; "saved": a copy kept earlier. */
  source: "live" | "backup" | "saved";
  /** When the list was true (ISO). */
  at: string;
};

const get = (url: string, ms = 15000) =>
  fetch(url, { next: { revalidate: 900 }, signal: AbortSignal.timeout(ms) })
    .then((r) => (r.ok ? r : null))
    .catch(() => null);

async function warnings(): Promise<WorldStorm[] | null> {
  const rss = await get(`${JTWC}/rss/jtwc.rss`);
  if (!rss) return null;
  const codes = warningCodes(await rss.text());
  const all = await Promise.all(
    codes.map(async (code) => {
      const r = await get(`${JTWC}/products/${code}.tcw`);
      return r ? parseTcw(await r.text(), code) : null;
    }),
  );
  // Cached copies can be old (the first look after a quiet spell gets the last one kept).
  return currentWarnings(all.filter((s): s is WorldStorm => s !== null));
}

/** The live storms in JTWC's best-track files, or null when none of the file lists answered. */
async function bestTracks(now: Date): Promise<WorldStorm[] | null> {
  const years = seasonYears(now);
  let answered = false;
  const found = await Promise.all(
    (Object.keys(years) as WorldBasin[]).flatMap((basin) =>
      years[basin].map(async (year) => {
        const dir = await get(`${RAL}/${year}/`, 8000);
        if (!dir) return [];
        answered = true;
        const nums = listDecks(await dir.text(), basin, year).slice(
          0,
          LOOK_AT[basin],
        );
        const out = await Promise.all(
          nums.map(async (num) => {
            const nn = String(num).padStart(2, "0");
            const f = await get(
              `${RAL}/${year}/b${basin}${nn}${year}.dat`,
              8000,
            );
            if (!f) return null;
            const fixes = parseBdeck(await f.text());
            return isActive(fixes, now.getTime())
              ? toWorldStorm(basin, year, num, fixes)
              : null;
          }),
        );
        return out.filter((s): s is WorldStorm => s !== null);
      }),
    ),
  );
  return answered ? found.flat() : null;
}

const KEY = "tropical_world_last";
const KEEP_MS = 12 * 3600_000;
let savedAt = 0;

export async function worldStormsInfo(): Promise<WorldResult | null> {
  const now = new Date();
  const [warned, best] = await Promise.all([
    warnings().catch(() => null),
    bestTracks(now).catch(() => null),
  ]);
  const m = mergeWorld(warned, best);
  // The saved copy is a convenience: a missing or failing database never empties the list.
  const db = (() => {
    try {
      return supabaseAdmin();
    } catch {
      return null;
    }
  })();
  if (m) {
    const out: WorldResult = { ...m, at: now.toISOString() };
    // Keep a copy for a bad hour, at most every 20 minutes per server.
    if (db && Date.now() - savedAt > 20 * 60_000) {
      savedAt = Date.now();
      void Promise.resolve(
        db
          .from("app_config")
          .upsert({ key: KEY, value: out }, { onConflict: "key" }),
      ).catch(() => {});
    }
    return out;
  }
  if (!db) return null;
  const { data } = await db
    .from("app_config")
    .select("value")
    .eq("key", KEY)
    .maybeSingle()
    .then(
      (r) => r,
      () => ({ data: null }),
    );
  const old = (data?.value ?? null) as WorldResult | null;
  if (old?.at && Date.now() - Date.parse(old.at) < KEEP_MS && old.storms)
    return { ...old, source: "saved" };
  return null;
}

/** The list alone, or null when nothing at all answered. */
export async function worldStorms(): Promise<WorldStorm[] | null> {
  return (await worldStormsInfo())?.storms ?? null;
}
