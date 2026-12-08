import { worldStormsInfo } from "@/lib/tropical/world";

/**
 * GET /api/tropical/world → every tropical cyclone outside NHC's basins (West Pacific, North
 * Indian Ocean, Southern Hemisphere): JTWC's warnings, topped up from its best-track files,
 * or the last list that worked when neither answers (`source` says which). Cached 15 minutes.
 */
export async function GET() {
  const info = await worldStormsInfo();
  if (!info)
    return Response.json(
      { error: "The Joint Typhoon Warning Center isn't answering right now." },
      { status: 502 },
    );
  return Response.json(
    { storms: info.storms, source: info.source, updated: info.at },
    {
      headers: {
        "Cache-Control":
          info.source === "live"
            ? "public, s-maxage=900, stale-while-revalidate=1800"
            : "public, s-maxage=120, stale-while-revalidate=600",
      },
    },
  );
}
