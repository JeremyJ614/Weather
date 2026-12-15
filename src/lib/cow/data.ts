/**
 * Warning Scorecard (W1-19), the job: once a month (riding the hourly jobs runner) it reads
 * IEM Cow's national tornado warning verification one year at a time, from 2008 on. Past
 * years are read once and kept (`cow/y<year>.json`, about 60 KB each); the current year is
 * read again when its copy is over 30 days old. The page reads one combined file,
 * `cow/scorecard.json`.
 */
import { readJson, writeJson } from "@/lib/ops/store";
import { combine, summarize, type Scorecard, type YearSum } from "./core";

export const FIRST = 2008;
const FILE = "cow/scorecard.json";
const DAY = 86_400_000;

async function fetchYear(year: number): Promise<YearSum> {
  const u = new URL("https://mesonet.agron.iastate.edu/api/1/cow.json");
  u.searchParams.set("begints", `${year}-01-01T00:00Z`);
  u.searchParams.set("endts", `${year + 1}-01-01T00:00Z`);
  u.searchParams.set("phenomena", "TO");
  u.searchParams.set("lsrtype", "TO");
  const r = await fetch(u, { signal: AbortSignal.timeout(120_000) });
  if (!r.ok) throw new Error(`IEM Cow ${year}: ${r.status}`);
  const j = (await r.json()) as {
    events?: { features?: { properties: Record<string, unknown> }[] };
    stormreports?: { features?: { properties: Record<string, unknown> }[] };
  };
  return summarize(
    year,
    j.events?.features ?? [],
    j.stormreports?.features ?? [],
  );
}

/** Reads at most two years a run so one run stays well inside the job's time limit. */
export async function scorecardTick(now = new Date()) {
  const thisYear = now.getUTCFullYear();
  const years: YearSum[] = [];
  let fetched = 0;
  const changed: number[] = [];
  for (let y = FIRST; y <= thisYear; y++) {
    const path = `cow/y${y}.json`;
    let s = await readJson<YearSum | null>(path, null);
    const stale =
      !s ||
      (y >= thisYear - 1 &&
        now.getTime() - Date.parse(s.built) > 30 * DAY &&
        // last year is final once its copy was built after its end
        !(y < thisYear && Date.parse(s.built) > Date.UTC(y + 1, 0, 15)));
    if (stale && fetched < 2) {
      fetched++;
      try {
        s = await fetchYear(y);
        await writeJson(path, s);
        changed.push(y);
      } catch (e) {
        if (!s) throw e;
      }
    }
    if (s) years.push(s);
  }
  const old = await readJson<Scorecard | null>(FILE, null);
  if (changed.length || !old) await writeJson(FILE, combine(years));
  return { years: years.length, changed };
}

export const latestScorecard = () => readJson<Scorecard | null>(FILE, null);
