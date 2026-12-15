import { getOutlook } from "@/lib/tropical/nhc";
import { loadADeck } from "@/lib/tropical/decks";
import { parseMembers } from "@/lib/tropical/spaghetti";
import type { SpagData } from "@/lib/spaghetti/core";

/**
 * GET /api/tv/spaghetti → Spaghetti Storm Track (W4-16), tropical side: the strongest active NHC
 * storm's GEFS members (from NHC's a-deck) in the video's shape, or `{ storm: null }` when the
 * tropics are quiet (the video then uses the GEFS winter low from the data branch).
 */
export async function GET() {
  try {
    const o = await getOutlook();
    const s = [...o.storms]
      .filter((x) => /^(al|ep|cp)\d{6}$/i.test(x.id))
      .sort((a, b) => b.kt - a.kt)[0];
    if (!s) return Response.json({ storm: null }, { headers: cache });
    const e = parseMembers(await loadADeck(s.id.toLowerCase())).gefs;
    if (!e || e.members.length < 5)
      return Response.json({ storm: null }, { headers: cache });
    const storm: SpagData = {
      kind: "tropical",
      name: s.title || s.name,
      cycle: e.dtg,
      members: e.members.map((m) => ({
        id: m.id,
        pts: m.pts.map((p) => [p[0], p[1], p[2], p[3]]),
      })),
    };
    return Response.json({ storm }, { headers: cache });
  } catch {
    return Response.json({ storm: null }, { headers: cache });
  }
}
const cache = {
  "Cache-Control": "public, s-maxage=1800, stale-while-revalidate=3600",
};
