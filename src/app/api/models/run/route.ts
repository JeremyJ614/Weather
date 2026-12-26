import { getColors } from "@/lib/colors/server";
import {
  MODELS,
  REGIONS,
  frameOf,
  rampColors,
  recentCycles,
  type ModelId,
} from "@/lib/models/render";
import { LIMITS, limited } from "@/lib/ratelimit";

/** GET /api/models/run?model=hrrr|rrfs|gfs|ecmwf|refs[&n=4..12] → recent cycles, forecast hours and every parameter with its legend. */
export async function GET(req: Request) {
  const slow = limited(req, "models/run", LIMITS.heavy);
  if (slow) return slow;
  const q = new URL(req.url).searchParams;
  const model = q.get("model") as ModelId;
  const m = MODELS[model];
  if (!m) return Response.json({ error: "Unknown model." }, { status: 400 });
  // Admin → Weather Center TV lists more runs to pick from (?n=12); viewers read the newest 4.
  const n = Math.min(12, Math.max(4, Number(q.get("n")) || 4));
  const [{ cycles, status }, colors] = await Promise.all([
    recentCycles(model, n),
    getColors(),
  ]);
  // Only when NOAA positively has nothing for 36 hours (never because a check timed out: those
  // are offered by the clock, lib/models/cycles.ts). The viewer keeps a saved copy for this.
  if (!cycles.length)
    return Response.json(
      {
        error: `${m.by} hasn't published a complete run yet. Try again soon.`,
        status: "down",
      },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  return Response.json(
    {
      label: m.label,
      res: m.res,
      by: m.by,
      credit: m.credit,
      // The viewer reads the model's files and draws the frames itself.
      tpl: m.tpl,
      tpl2: m.tpl2,
      /** live: NOAA confirmed these runs; estimated: NOAA didn't answer, so by the clock; saved: the last confirmed list. */
      status,
      asOf: Date.now(),
      cycles,
      hours: m.hours,
      short: m.short,
      fine: m.fine,
      regions: Object.entries(REGIONS).map(([id, r]) => ({
        id,
        ...r,
        f: frameOf(model, r.b),
      })),
      params: m.params.map((p) => ({
        key: p.key,
        label: p.label,
        group: p.group,
        unit: p.unit,
        levels: p.levels,
        full: !!p.full,
        clearAbove: !!p.clearAbove,
        // How to read the field from the model file (for frames drawn in the browser).
        file: p.file,
        match: p.match,
        also: p.also,
        extra: p.extra,
        combine: p.combine,
        coarse: p.coarse,
        to: p.to,
        from: p.from,
        kinds: p.kinds,
        fine: p.fine,
        win: p.win,
        hours: p.hours,
        late: p.late,
        colors: rampColors(p, colors),
      })),
    },
    {
      headers: {
        // A day of stale-while-revalidate: if the function or NOAA has a bad hour, the edge keeps
        // answering with the last good list (the viewer checks each frame and steps back a run
        // if one is missing) instead of an error. A guessed list is kept only briefly.
        "Cache-Control":
          status === "live"
            ? "public, s-maxage=120, stale-while-revalidate=86400"
            : "public, s-maxage=20, stale-while-revalidate=3600",
      },
    },
  );
}
