import "server-only";
import { QUOTA } from "@/lib/ops/watchdog";
import { HOBBY, usageReport } from "@/lib/ops/usage";
import {
  coming,
  dayAfter,
  fills,
  level,
  monthly,
  type Level,
  type Point,
} from "@/lib/ops/forecast";
import type { Unit } from "./units";

export type Limit = {
  id: string;
  name: string;
  by: "Supabase" | "Vercel" | "Mapbox";
  /** Measured, or counted by the app itself. */
  exact: boolean;
  unit: Unit;
  limit: number;
  now: number;
  /** Usual change (or use) a day. */
  pace: number;
  days: number | null;
  level: Level;
  /** Starts over every month. */
  fresh: boolean;
  /** Where the month ends, for one that starts over. */
  ends?: number;
  past: Point[];
  ahead: Point[];
};

export const MAP_LOADS = 45_000;

/** What was read, turned into one row per limit, soonest first. */
export function limitsFrom(o: {
  today: string;
  snaps: { day: string; db_bytes: number; storage_bytes: number }[];
  usage: Awaited<ReturnType<typeof usageReport>> | null;
  maps: number;
}): Limit[] {
  const { today, snaps } = o;
  const out: Limit[] = [];
  const pile = (id: string, name: string, p: Point[], limit: number) => {
    const f = fills(p, limit);
    const last = p.at(-1)?.day ?? today;
    // The dashed line runs to the day it fills, or a year on when it isn't coming.
    const to = coming(f.days) && f.days ? f.days : 365;
    out.push({
      id,
      name,
      by: "Supabase",
      exact: true,
      unit: "mb",
      limit,
      now: f.now,
      pace: f.pace,
      days: f.days,
      level: level(f.days),
      fresh: false,
      past: p.slice(-120),
      ahead: [
        { day: last, v: f.now },
        {
          day: dayAfter(last, to),
          v: Math.min(limit, Math.max(0, f.now + Math.max(0, f.pace) * to)),
        },
      ],
    });
  };
  pile(
    "db",
    "Database",
    snaps.map((x) => ({ day: x.day, v: x.db_bytes })),
    QUOTA.dbBytes,
  );
  pile(
    "files",
    "Stored files",
    snaps.map((x) => ({ day: x.day, v: x.storage_bytes })),
    QUOTA.storageBytes,
  );

  const month = today.slice(0, 7);
  const end = dayAfter(`${dayAfter(`${month}-28`, 4).slice(0, 7)}-01`, -1);
  const allowance = (
    id: string,
    name: string,
    by: Limit["by"],
    p: Point[],
    limit: number,
    unit: Unit,
    exact = false,
  ) => {
    const m = monthly(p, limit, today);
    let sum = 0;
    const mine = p.filter((x) => x.day.startsWith(month));
    const seen = mine.reduce((a, x) => a + x.v, 0);
    const past = mine.map((x) => ({ day: x.day, v: (sum += x.v) }));
    // The days before counting began are added at the usual pace, so the line ends at what was used.
    for (const x of past) x.v += m.used - seen;
    out.push({
      id,
      name,
      by,
      exact,
      unit,
      limit,
      now: m.used,
      pace: m.daily,
      days: m.days,
      level: level(m.days),
      fresh: true,
      ends: m.ends,
      past: past.length ? past : [{ day: today, v: m.used }],
      ahead: [
        { day: today, v: m.used },
        { day: end > today ? end : today, v: m.ends },
      ],
    });
  };
  if (o.usage?.measuredDays) {
    allowance(
      "calls",
      "Server calls",
      "Vercel",
      o.usage.rows.map((r) => ({ day: r.day, v: r.calls })),
      HOBBY.calls,
      "n",
    );
    allowance(
      "cpu",
      "Processor time",
      "Vercel",
      o.usage.rows.map((r) => ({ day: r.day, v: r.cpuMs / 3.6e6 })),
      HOBBY.cpuHours,
      "h",
    );
  }
  // Only the month's total is kept for map loads, so its days are an even share of it.
  const n = +today.slice(8);
  allowance(
    "maps",
    "Map loads",
    "Mapbox",
    Array.from({ length: n }, (_, i) => ({
      day: dayAfter(today, i - n + 1),
      v: o.maps / n,
    })),
    MAP_LOADS,
    "n",
    true,
  );
  return out.sort(
    (a, b) =>
      (a.days ?? 1e9) - (b.days ?? 1e9) || b.now / b.limit - a.now / a.limit,
  );
}
