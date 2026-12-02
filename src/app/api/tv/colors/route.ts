import { getColors } from "@/lib/colors/server";

/** GET /api/tv/colors → the owner's color overrides (Map & data colors), for the TV's screens. */
export async function GET() {
  try {
    return Response.json(await getColors(), {
      headers: {
        "Cache-Control": "public, s-maxage=120, stale-while-revalidate=3600",
      },
    });
  } catch {
    return Response.json({}, { status: 200 });
  }
}
