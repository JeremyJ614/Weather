import { loadADeck } from "@/lib/tropical/decks";
import { parseMembers } from "@/lib/tropical/spaghetti";
import { LIMITS, limited } from "@/lib/ratelimit";

/**
 * GET /api/tropical/spaghetti?storm=al102026[&cycle=2026102000] → one run of the GEFS (and, when
 * NHC's deck carries it, ECMWF) ensemble: every member's track, the mean, and the runs on file. Cached at the CDN for 30 minutes, a day
 * for past seasons.
 */
export async function GET(req: Request) {
  const slow = limited(req, "tropical/spaghetti", LIMITS.normal);
  if (slow) return slow;
  const q = new URL(req.url).searchParams;
  const id = String(q.get("storm") ?? "").toLowerCase();
  const cycle = /^\d{10}$/.test(q.get("cycle") ?? "")
    ? q.get("cycle")!
    : undefined;
  if (!/^(al|ep|cp)\d{6}$/.test(id))
    return Response.json({ error: "Pick a storm." }, { status: 400 });
  try {
    const s = parseMembers(await loadADeck(id), cycle);
    const past = Number(id.slice(-4)) < new Date().getUTCFullYear();
    return Response.json(
      { storm: id, ...s },
      {
        headers: {
          "Cache-Control": past
            ? "public, s-maxage=86400, stale-while-revalidate=604800"
            : "public, s-maxage=1800, stale-while-revalidate=3600",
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
