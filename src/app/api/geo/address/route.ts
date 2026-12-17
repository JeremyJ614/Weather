import { LIMITS, limited } from "@/lib/ratelimit";

/**
 * GET /api/geo/address?q=123 Main St, Norman, OK → { hit: { lat, lon, label } | null }. The US
 * Census geocoder (free, no key) for street addresses; the CDN keeps each answer a month so a
 * repeat lookup never reaches our server.
 */
export async function GET(request: Request) {
  const slow = limited(request, "geo/address", LIMITS.heavy);
  if (slow) return slow;
  const q = (new URL(request.url).searchParams.get("q") ?? "")
    .trim()
    .slice(0, 120);
  if (q.length < 5) return Response.json({ hit: null });
  try {
    const r = await fetch(
      `https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?address=${encodeURIComponent(q)}&benchmark=Public_AR_Current&format=json`,
      { signal: AbortSignal.timeout(8000) },
    );
    if (!r.ok) throw new Error(String(r.status));
    const j = (await r.json()) as {
      result?: {
        addressMatches?: {
          matchedAddress?: string;
          coordinates?: { x?: number; y?: number };
        }[];
      };
    };
    const m = j.result?.addressMatches?.[0];
    const lat = m?.coordinates?.y;
    const lon = m?.coordinates?.x;
    const hit =
      typeof lat === "number" && typeof lon === "number"
        ? {
            lat: Math.round(lat * 1e4) / 1e4,
            lon: Math.round(lon * 1e4) / 1e4,
            label: String(m?.matchedAddress ?? q)
              .toLowerCase()
              .replace(/\b\w/g, (c) => c.toUpperCase())
              .replace(
                /, (\w\w), (\d{5})$/,
                (_, st: string, z: string) => `, ${st.toUpperCase()} ${z}`,
              ),
          }
        : null;
    return Response.json(
      { hit },
      {
        headers: { "Cache-Control": "public, s-maxage=2592000, max-age=86400" },
      },
    );
  } catch {
    return Response.json(
      {
        hit: null,
        error:
          "The Census address finder isn't answering. Try a city and state.",
      },
      { status: 502 },
    );
  }
}
