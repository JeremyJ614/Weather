import {
  CONUS,
  camFor,
  conusPad,
  landOf,
  listGeo,
  paperOf,
  quickSvg,
} from "@/features/maps/quick";
import { getColors } from "@/lib/colors/server";
import { trackLines } from "@/lib/history/lines";
import { tornadoTracks } from "@/lib/history/data";
import nation from "@/lib/map/data/usNationAlbers.json";
import states from "@/lib/map/data/usStatesAlbers.json";
import { nationalFor } from "@/lib/map/settings";
import { getMapConfig } from "@/lib/map/settings-server";
import { LIMITS, limited } from "@/lib/ratelimit";

export const maxDuration = 60;

/**
 * GET /api/history/first → Severe Weather History's opening map as a small SVG: this year's
 * tornado paths over the page's own basemap colors. The page sends it with its HTML, so the
 * paths are on screen while the app's code is still loading (bug 462). The address carries the
 * colors' fingerprint and the basemap, only so a change to either is a new address.
 */
export async function GET(req: Request) {
  const slow = limited(req, "history/first", LIMITS.heavy);
  if (slow) return slow;
  const year = new Date().getUTCFullYear();
  try {
    const [{ settings }, colors, tracks] = await Promise.all([
      getMapConfig(),
      getColors(),
      tornadoTracks(`${year}-01-01`, `${year + 1}-01-01`, 3600),
    ]);
    const look = nationalFor(settings, "severe-weather-history");
    if (look === "flat")
      return new Response("This page draws its own flat map.", { status: 404 });
    const [w, h] = [975, 610];
    const svg = quickSvg(
      camFor(CONUS, w, h, conusPad(w)),
      paperOf(look, colors),
      landOf({
        nation: (nation as { nation: string }).nation,
        states: (states as { states: { d: string }[] }).states,
      }),
      listGeo({ lines: trackLines(tracks, colors) }),
    );
    return new Response(svg, {
      headers: {
        "Content-Type": "image/svg+xml",
        "Cache-Control":
          "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400",
      },
    });
  } catch {
    return new Response("The damage survey service isn't answering.", {
      status: 502,
    });
  }
}
