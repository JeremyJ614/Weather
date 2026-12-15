import { getWarnFx } from "@/lib/warnfx-server";

/** GET /api/warnfx → the owner's warning map effect settings (on, pages off, pace, strength). */
export async function GET() {
  return Response.json(await getWarnFx(), {
    headers: {
      "Cache-Control": "public, s-maxage=120, stale-while-revalidate=3600",
    },
  });
}
