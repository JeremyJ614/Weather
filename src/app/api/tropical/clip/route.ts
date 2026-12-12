import { loadADeck, loadBestText } from "@/lib/tropical/decks";
import { parseA } from "@/lib/tropical/atcf";
import {
  deckIds,
  parseBest,
  stormName,
  summariseStorm,
} from "@/lib/tropical/season";
import {
  coneBasin,
  ofclCycles,
  pickCycle,
  verify,
  type FcPoint,
} from "@/lib/tropical/clip";
import { addHours, type Best } from "@/lib/tropical/atcf";
import { gunzipSync } from "node:zlib";
import { LIMITS, limited } from "@/lib/ratelimit";

export const maxDuration = 30;

const ATCF = "https://ftp.nhc.noaa.gov/atcf";
const ID = /^(al|ep|cp)\d{6}$/;

/** The strongest storm NHC is tracking right now, if any. */
async function activeStorm(): Promise<string | null> {
  try {
    const r = await fetch("https://www.nhc.noaa.gov/CurrentStorms.json", {
      next: { revalidate: 600 },
    });
    if (!r.ok) return null;
    const j = (await r.json()) as {
      activeStorms?: { id: string; intensity?: string }[];
    };
    const list = (j.activeStorms ?? [])
      .filter((s) => ID.test(s.id))
      .sort((a, b) => Number(b.intensity) - Number(a.intensity));
    return list[0]?.id ?? null;
  } catch {
    return null;
  }
}

/** The strongest Atlantic storm of the newest season that had a hurricane. */
async function strongestPast(): Promise<string | null> {
  const now = new Date().getUTCFullYear();
  for (const year of [now, now - 1]) {
    const current = year === now;
    const dir = current ? `${ATCF}/btk/` : `${ATCF}/archive/${year}/`;
    const list = await fetch(dir, { next: { revalidate: 3 * 3600 } }).catch(
      () => null,
    );
    if (!list?.ok) continue;
    const ids = deckIds(await list.text(), "al", year);
    const storms = (
      await Promise.all(
        ids.map(async (id) => {
          const r = await fetch(`${dir}b${id}.dat${current ? "" : ".gz"}`, {
            next: { revalidate: current ? 3 * 3600 : 30 * 86400 },
          }).catch(() => null);
          if (!r?.ok) return null;
          const text = current
            ? await r.text()
            : gunzipSync(Buffer.from(await r.arrayBuffer())).toString("utf8");
          return summariseStorm(id, text);
        }),
      )
    ).filter((s) => s !== null);
    const top = storms
      .filter((s) => s.peakKt >= 64)
      .sort((a, b) => b.peakKt - a.peakKt || b.ace - a.ace)[0];
    if (top) return top.id;
  }
  return null;
}

/**
 * GET /api/tropical/clip?storm=auto|al132025[&cycle=2025102412] → what the Hurricane Track and Cone
 * video draws: NHC's own forecast (OFCL) for one cycle, the storm's best track before it and after
 * it, and each forecast hour checked against where the storm really was. `auto` takes the strongest
 * storm NHC is tracking now (its newest forecast), or the season's strongest hurricane when none
 * is active (the forecast whose five days end just after the peak).
 */
export async function GET(req: Request) {
  const slow = limited(req, "tropical/clip", LIMITS.normal);
  if (slow) return slow;
  const q = new URL(req.url).searchParams;
  const asked = String(q.get("storm") ?? "auto").toLowerCase();
  const cycleAsked = /^\d{10}$/.test(q.get("cycle") ?? "")
    ? q.get("cycle")!
    : null;
  if (asked !== "auto" && !ID.test(asked))
    return Response.json({ error: "Pick a storm." }, { status: 400 });
  try {
    const live = asked === "auto" ? await activeStorm() : null;
    const id = asked === "auto" ? (live ?? (await strongestPast())) : asked;
    if (!id) throw new Error("storm");
    const [a, bText] = await Promise.all([loadADeck(id), loadBestText(id)]);
    const { name, points } = parseBest(bText);
    const best = new Map<string, Best>(
      points.map((p) => [
        p.dtg,
        { dtg: p.dtg, lat: p.lat, lon: p.lon, kt: p.kt },
      ]),
    );
    const cycles = ofclCycles(parseA(a));
    if (!cycles.length || !points.length) throw new Error("forecast");
    const life = points.filter((p) => p.type !== "DB" && p.type !== "LO");
    const peak = life.reduce(
      (m, p) => (p.kt > m.kt ? p : m),
      life[0] ?? points[0],
    );
    const over = !live && Number(id.slice(-4)) <= new Date().getUTCFullYear();
    const cyc = cycleAsked
      ? (cycles.find((c) => c.dtg === cycleAsked) ?? null)
      : live || !over
        ? cycles[cycles.length - 1]
        : pickCycle(cycles, best, peak.dtg);
    // A storm still going: its newest forecast; a finished one with no usable forecast stays an error.
    if (!cyc) throw new Error("cycle");
    const cone = coneBasin(id);
    const forecast: FcPoint[] = cyc.points;
    const past = points
      .filter((p) => p.dtg <= cyc.dtg)
      .slice(-80)
      .map((p) => [p.lat, p.lon, p.kt]);
    const end = addHours(cyc.dtg, 132);
    const actual = points
      .filter((p) => p.dtg > cyc.dtg && p.dtg <= end)
      .map((p) => ({
        dtg: p.dtg,
        lat: p.lat,
        lon: p.lon,
        kt: p.kt,
        type: p.type,
      }));
    return Response.json(
      {
        id,
        name: stormName(id, name),
        year: Number(id.slice(-4)),
        live: !!live,
        cycle: cyc.dtg,
        cone,
        forecast,
        past,
        actual,
        checks: verify(forecast, cyc.dtg, best, cone),
        peak: { kt: peak.kt, mb: peak.mb, dtg: peak.dtg },
        now: past[past.length - 1] ?? null,
      },
      {
        headers: {
          "Cache-Control": live
            ? "public, s-maxage=1800, stale-while-revalidate=3600"
            : "public, s-maxage=86400, stale-while-revalidate=604800",
        },
      },
    );
  } catch {
    return Response.json(
      { error: "NHC's forecast archive isn't answering right now." },
      { status: 502 },
    );
  }
}
