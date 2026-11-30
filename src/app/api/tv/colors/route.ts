import { getColors } from "@/lib/colors/server";

/** GET /api/tv/colors → the owner's color overrides (Map & data colors), for the TV's screens. */
export async function GET() {
  try {
    return Response.json(await getColors(), {
      headers: {
        "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400",
      },
    });
  } catch {
    return Response.json({}, { status: 200 });
  }
}
