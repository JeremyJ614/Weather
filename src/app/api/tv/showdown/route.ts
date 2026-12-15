import { showdown } from "@/lib/models/showdown";
import { FIGHTERS } from "@/lib/models/showdown-core";
import { LIMITS, limited } from "@/lib/ratelimit";

/** GET /api/tv/showdown?city=Denver&kind=snow&days=5&models=gfs,ecmwf,aifs → the Model Showdown's data (W3-6). */
export async function GET(req: Request) {
  const slow = limited(req, "tv/showdown", LIMITS.normal);
  if (slow) return slow;
  const q = new URL(req.url).searchParams;
  const kind = q.get("kind") === "snow" ? "snow" : "rain";
  const days = Math.min(10, Math.max(1, Number(q.get("days")) || 5));
  const keys = (q.get("models") ?? "gfs,ecmwf,aifs")
    .split(",")
    .filter((k) => FIGHTERS.some((f) => f.key === k))
    .slice(0, 3);
  if (keys.length < 2)
    return Response.json(
      { error: "Pick two or three models." },
      { status: 400 },
    );
  try {
    return Response.json(
      await showdown(q.get("city") ?? "Denver", kind, days, keys),
      {
        headers: {
          "Cache-Control":
            "public, s-maxage=10800, stale-while-revalidate=3600",
        },
      },
    );
  } catch {
    return Response.json(
      { error: "The model feed isn't answering right now." },
      { status: 502 },
    );
  }
}
