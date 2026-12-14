import { LIMITS, limited } from "@/lib/ratelimit";

/**
 * GET /api/sky/sats → the orbits (two line elements) of the space stations, Hubble and about 150
 * of the brightest satellites, from CelesTrak, for the Space Station & Satellite Passes page. The
 * passes are worked out in the visitor's browser. Cached six hours at the edge (CelesTrak asks
 * clients not to fetch more than every two hours).
 */
type Sat = { id: number; name: string; l1: string; l2: string };

const SRC = "https://celestrak.org/NORAD/elements/gp.php?FORMAT=tle&GROUP=";

function parse(txt: string): Sat[] {
  const lines = txt
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .filter(Boolean);
  const out: Sat[] = [];
  for (let i = 0; i + 2 < lines.length + 1; i += 3) {
    const [name, l1, l2] = lines.slice(i, i + 3);
    if (!l1?.startsWith("1 ") || !l2?.startsWith("2 ")) continue;
    out.push({ id: Number(l1.slice(2, 7)), name: name.trim(), l1, l2 });
  }
  return out;
}

async function group(g: string) {
  const r = await fetch(SRC + g, {
    next: { revalidate: 21600 },
    signal: AbortSignal.timeout(12000),
  });
  if (!r.ok) throw new Error(`CelesTrak ${r.status}`);
  return parse(await r.text());
}

export async function GET(req: Request) {
  const slow = limited(req, "sky/sats", LIMITS.normal);
  if (slow) return slow;
  try {
    // The stations group also lists station modules and cubesats; only the two crewed stations
    // are kept (ISS, Tiangong's core Tianhe), with Hubble by its catalog number.
    const [stations, hubble, visual] = await Promise.all([
      group("stations"),
      fetch(`${SRC.replace("GROUP=", "CATNR=")}20580`, {
        next: { revalidate: 21600 },
        signal: AbortSignal.timeout(12000),
      })
        .then((r) => (r.ok ? r.text() : ""))
        .then(parse)
        .catch(() => [] as Sat[]),
      group("visual").catch(() => [] as Sat[]),
    ]);
    const seen = new Set<number>();
    const sats = [
      ...stations.filter((s) => s.id === 25544 || s.id === 48274),
      ...hubble,
      ...visual,
    ].filter((s) => (seen.has(s.id) ? false : (seen.add(s.id), true)));
    if (!sats.some((s) => s.id === 25544)) throw new Error("no ISS");
    return Response.json(
      { at: new Date().toISOString(), sats },
      {
        headers: {
          "Cache-Control":
            "public, s-maxage=21600, stale-while-revalidate=172800",
        },
      },
    );
  } catch {
    return Response.json(
      { error: "The satellite orbits aren't answering right now." },
      { status: 502 },
    );
  }
}
