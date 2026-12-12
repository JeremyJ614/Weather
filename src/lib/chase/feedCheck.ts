import type { Report } from "@/lib/warnings/reports";

/**
 * Is the Local Storm Report feed complete for a day? (A4, Z12 #16.) IEM's list is the one
 * every grade is built on; SPC publishes its own daily list of tornado, hail and wind reports
 * from the same NWS reports. If IEM's convective reports are far fewer than SPC's, IEM's
 * answer was cut short, and grading it would call a busy day quiet. Pure apart from the one
 * fetch in `spcReportCount`.
 */

/** Counts the report rows in SPC's daily CSV: tornado, hail and wind sections, headers skipped. */
export function countSpcRows(csv: string): number {
  let n = 0;
  for (const line of csv.split(/\r?\n/)) {
    const t = line.trim();
    if (!t || /^Time,/i.test(t)) continue;
    // A report row starts with its four digit UTC time.
    if (/^\d{3,4},/.test(t)) n += 1;
  }
  return n;
}

/** SPC's count of convective reports for a chase day (12Z to 12Z), or null when it can't be read. */
export async function spcReportCount(
  day: string,
  fetcher: typeof fetch = fetch,
): Promise<number | null> {
  const ymd = day.replaceAll("-", "").slice(2);
  try {
    const r = await fetcher(
      `https://www.spc.noaa.gov/climo/reports/${ymd}_rpts.csv`,
      {
        next: { revalidate: 86400 },
        signal: AbortSignal.timeout(15000),
      } as RequestInit,
    );
    if (!r.ok) return null;
    return countSpcRows(await r.text());
  } catch {
    return null;
  }
}

const convective = (r: Pick<Report, "kind" | "type">) =>
  ["tornado", "hail", "wind"].includes(r.kind) &&
  !/NON-TSTM|HIGH SUST|NON TSTM/i.test(r.type);

/**
 * The feed passes when SPC's list can't be read (nothing to compare against), when SPC has
 * too few reports to judge by, or when IEM holds at least 70% of SPC's count. IEM keeps
 * duplicates SPC filters out, so a full feed is normally above 100%.
 */
export function feedComplete(
  reports: Pick<Report, "kind" | "type">[],
  spc: number | null,
): { ok: boolean; iem: number; spc: number | null } {
  const iem = reports.filter(convective).length;
  if (spc == null || spc < 15) return { ok: true, iem, spc };
  return { ok: iem >= spc * 0.7, iem, spc };
}
