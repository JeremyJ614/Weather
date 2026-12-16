import { addHours, battle, latestTracks, rank } from "@/lib/tropical/atcf";
import { loadDecks } from "@/lib/tropical/decks";
import { alignTracks } from "@/lib/tropical/geo";
import { LIMITS, limited } from "@/lib/ratelimit";

/**
 * GET /api/tropical/models?storm=ep202026 → each roster model's newest track, the best
 * track so far and the leaderboard. The a-deck is a few MB, so the result (small) is what
 * gets cached, at the CDN, for 30 minutes.
 */
export async function GET(req: Request) {
  const slow = limited(req, "tropical/models", LIMITS.normal);
  if (slow) return slow;
  const id = String(
    new URL(req.url).searchParams.get("storm") ?? "",
  ).toLowerCase();
  if (!/^(al|ep|cp|wp|io|sh)\d{6}$/.test(id))
    return Response.json({ error: "Pick a storm." }, { status: 400 });
  try {
    const { rows, best } = await loadDecks(id);
    const sorted = [...best.values()].sort((x, y) =>
      x.dtg.localeCompare(y.dtg),
    );
    // Every track and the best track share one longitude frame, so a storm crossing the date
    // line is drawn across it, not round the world.
    const framed = alignTracks(
      latestTracks(rows),
      sorted.map(({ lat, lon, kt, dtg }) => ({ lat, lon, kt, dtg })),
    );
    return Response.json(
      {
        storm: id,
        tracks: framed.tracks,
        best: framed.best,
        board: rank(battle(rows, best)),
        // NHC's forecast cycles that could be checked: a 48-hour position the storm has passed.
        cycles: new Set(
          rows
            .filter(
              (r) =>
                r.tech === "OFCL" &&
                r.tau === 48 &&
                best.has(addHours(r.dtg, 48)),
            )
            .map((r) => r.dtg),
        ).size,
      },
      {
        headers: {
          "Cache-Control": "public, s-maxage=1800, stale-while-revalidate=3600",
        },
      },
    );
  } catch {
    return Response.json(
      { error: "NHC's model data isn't answering right now." },
      { status: 502 },
    );
  }
}
