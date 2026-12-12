/**
 * SPC's tornado dates are the calendar date on Central Standard Time (UTC minus 6 hours, all
 * year), not UTC: Rolling Fork's EF4 at 00:57 UTC on March 25, 2023 is March 24 in SPC's database.
 * Dating the damage-survey tracks the same way keeps a day's, month's and year's counts equal to
 * SPC's for the same tornadoes.
 */
export const cstDate = (ms: number) =>
  new Date(ms - 6 * 3600_000).toISOString().slice(0, 10);

/** The damage survey's `stormdate` filter for CST dates from `start` up to (not including) `end`. */
export const cstWhere = (start: string, end: string) =>
  `stormdate >= timestamp '${start} 06:00:00' AND stormdate < timestamp '${end} 06:00:00'`;
