import {
  monthDone,
  warningLog,
  warningLogMonth,
  type WarnPoly,
} from "@/lib/history/data";
import { LIMITS, limited } from "@/lib/ratelimit";
import { POLY_KINDS, WARN_KINDS } from "@/lib/warnings/combo";
import { zoneWarnLog } from "@/lib/history/zonewarn";

export const maxDuration = 60;

const KINDS = WARN_KINDS;
const DAY = 86_400_000;

/**
 * GET /api/history/warnlog?kind=TO&start=2026-12-01T00:00Z&end=2026-12-08T00:00Z (Jay's Social
 * Corner counter videos): each warning of that kind issued in the window, with when it was issued
 * and ends, where, its state and how severe. A window is up to 32 days, 2008 on.
 * GET ?kind=TO&month=2025-04 → one whole calendar month; a finished month is filed once, so a
 * video that reaches back a year or two asks for each month and joins them. A window or month
 * that has ended never changes, so it is held at the edge for a week; one still running refreshes
 * every half hour. `kind` is TO, SV or FF, or several joined by commas (the combined counter); since
 * fix list 8 also the county and zone families (WN winter, TP tropical, HT heat, HW high wind, FW
 * red flag, FL flood, DS dust storm), read from the IEM's VTEC archive each time.
 */
export async function GET(req: Request) {
  const slow = limited(req, "history/warnlog", LIMITS.heavy);
  if (slow) return slow;
  const q = new URL(req.url).searchParams;
  // One kind or several ("TO,SV,FF"), always in the same order so the edge shares answers.
  const asked = (q.get("kind") ?? "TO").split(",");
  const kinds = KINDS.filter((k) => asked.includes(k));
  const month = q.get("month");
  const now = Date.now();
  if (
    !kinds.length ||
    asked.some((k) => !(KINDS as readonly string[]).includes(k))
  )
    return Response.json({ error: "Pick a window." }, { status: 400 });
  const wanted = new Set<string>(kinds);
  const poly = kinds.filter((k) => POLY_KINDS.includes(k));
  const zone = kinds.filter((k) => !POLY_KINDS.includes(k));
  const edge = (ttl: number) => ({
    "Cache-Control": `public, s-maxage=${ttl}, stale-while-revalidate=${ttl}`,
  });
  const failed = () =>
    Response.json(
      { error: "The warning archive isn't answering right now." },
      { status: 502 },
    );
  if (month) {
    if (
      !/^\d{4}-(0[1-9]|1[0-2])$/.test(month) ||
      month < "2008-01" ||
      month > new Date(now).toISOString().slice(0, 7)
    )
      return Response.json({ error: "Pick a month." }, { status: 400 });
    try {
      const start = Date.UTC(+month.slice(0, 4), +month.slice(5, 7) - 1, 1);
      const stop = Date.UTC(+month.slice(0, 4), +month.slice(5, 7), 1);
      const iso = (ms: number) => new Date(ms).toISOString().slice(0, 16) + "Z";
      const [a, b] = await Promise.all([
        poly.length ? warningLogMonth(month) : [],
        zone.length
          ? zoneWarnLog(iso(start), iso(Math.min(stop, now)), zone)
          : [],
      ]);
      const events = [
        ...a.filter((e) => wanted.has(e.k)),
        ...b.filter((e) => e.t >= start && e.t < stop),
      ].sort((x, y) => x.t - y.t);
      return Response.json(
        {
          start,
          end: Date.UTC(+month.slice(0, 4), +month.slice(5, 7), 1),
          events,
        },
        { headers: edge(monthDone(month) ? 7 * 86_400 : 1800) },
      );
    } catch {
      return failed();
    }
  }
  const start = Date.parse(q.get("start") ?? "");
  const end = Date.parse(q.get("end") ?? "");
  if (
    !Number.isFinite(start) ||
    !Number.isFinite(end) ||
    end <= start ||
    end - start > 32 * DAY + 3_600_000 ||
    start < Date.UTC(2008, 0, 1) ||
    start > now
  )
    return Response.json({ error: "Pick a window." }, { status: 400 });
  // Whole hours, so everyone asking in the same hour shares one answer.
  const hour = (ms: number) => Math.floor(ms / 3_600_000) * 3_600_000;
  const s = hour(start);
  const e = Math.min(hour(end), hour(now));
  const iso = (ms: number) => new Date(ms).toISOString().slice(0, 16) + "Z";
  try {
    // Each warning belongs to the window it was issued in, so windows laid end to end never
    // count one twice.
    const [a, b] = await Promise.all([
      poly.length ? warningLog(iso(s), iso(e), poly as WarnPoly["kind"][]) : [],
      zone.length ? zoneWarnLog(iso(s), iso(e), zone) : [],
    ]);
    const events = [...a, ...b]
      .filter((x) => x.t >= s && x.t < e)
      .sort((x, y) => x.t - y.t);
    return Response.json(
      { start: s, end: e, events },
      { headers: edge(e < now - 3 * 3_600_000 ? 7 * 86_400 : 1800) },
    );
  } catch {
    return failed();
  }
}
