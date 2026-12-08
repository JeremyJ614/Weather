import { warningLog, type WarnPoly } from "@/lib/history/data";
import { LIMITS, limited } from "@/lib/ratelimit";

export const maxDuration = 60;

const KINDS = ["TO", "SV", "FF"] as const;
const DAY = 86_400_000;

/**
 * GET /api/history/warnlog?kind=TO&start=2026-12-01T00:00Z&end=2026-12-08T00:00Z (Jay's Social
 * Corner counter videos): each warning of that kind issued in the window, with when it was issued
 * and ends, where, its state and how severe. Windows are up to 10 days, 2008 on. A window that has
 * ended never changes, so it is held at the edge for a week; one still running refreshes every
 * half hour. `kind` is TO, SV or FF.
 */
export async function GET(req: Request) {
  const slow = limited(req, "history/warnlog", LIMITS.heavy);
  if (slow) return slow;
  const q = new URL(req.url).searchParams;
  const kind = q.get("kind") ?? "TO";
  const start = Date.parse(q.get("start") ?? "");
  const end = Date.parse(q.get("end") ?? "");
  const now = Date.now();
  if (
    !(KINDS as readonly string[]).includes(kind) ||
    !Number.isFinite(start) ||
    !Number.isFinite(end) ||
    end <= start ||
    end - start > 10 * DAY + 3_600_000 ||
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
    const events = await warningLog(iso(s), iso(e), [kind as WarnPoly["kind"]]);
    const ttl = e < now - 3 * 3_600_000 ? 7 * 86_400 : 1800;
    return Response.json(
      { start: s, end: e, events },
      {
        headers: {
          "Cache-Control": `public, s-maxage=${ttl}, stale-while-revalidate=${ttl}`,
        },
      },
    );
  } catch {
    return Response.json(
      { error: "The warning archive isn't answering right now." },
      { status: 502 },
    );
  }
}
