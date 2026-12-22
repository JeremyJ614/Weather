import { probSevere } from "@/lib/engines/probsevere";
import { engineStats, logFlags } from "@/lib/engines/verify";
import { isLive } from "@/lib/extras/items";
import { shared } from "@/lib/net/shared";
import { getSiteDefaults } from "@/lib/settings";

/** The newest file, graded and logged once (MRMS posts one every two minutes). */
async function newest() {
  const [d, stats] = await Promise.all([
    probSevere(),
    engineStats("tor").catch(() => null),
  ]);
  // Storms ProbTor gives 10%+ in the next 20 minutes are checked against tornado reports
  // (post-launch A1 "skill-scores"; 10% rather than 40% is the owner's pick T1, so the card
  // fills in through quiet months): one flag per storm per hour.
  await logFlags(
    "tor",
    d.storms
      .filter((x) => x.p20 >= 10)
      .map((x) => ({
        key: `${x.id}:${d.at.slice(0, 13)}`,
        at: Date.parse(d.at),
        lat: x.lat,
        lon: x.lon,
        label: `${x.place} (ProbTor ${x.p20}%)`,
        window_min: 45,
        radius_km: 25,
      })),
  ).catch(() => {});
  return { ...d, stats };
}

/** ProbTor from the newest ProbSevere file (Extras → Weather Engines). */
export async function GET() {
  const { extras } = await getSiteDefaults();
  // ProbTor switched off or hidden in admin → Extras.
  if (!isLive(extras, "tor")) return new Response("Not found", { status: 404 });
  try {
    const answer = await shared("probtor", 110_000, newest);
    return Response.json(answer, {
      headers: {
        "Cache-Control": "public, s-maxage=120, stale-while-revalidate=120",
      },
    });
  } catch (e) {
    return Response.json(
      { error: e instanceof Error ? e.message : "ProbSevere is unavailable" },
      { status: 502 },
    );
  }
}
