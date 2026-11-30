/**
 * GET /api/stormscope/live → { volumes } the StormScope builds on the scope-live branch
 * (.github/workflows/stormscope.yml): scans kept in History (`keep`) and the newest others, each
 * with the base URL its files load from.
 */
const RAW = "https://raw.githubusercontent.com/JeremyJ614/Weather/scope-live";

type Vol = {
  id: string;
  radar: string;
  time: string;
  name: string;
  mode: string;
  /** Kept in History from Admin → StormScope scans. */
  keep?: boolean;
  /** The couplet's ΔV (m/s), when the builder found one. */
  dv?: number;
};

export async function GET() {
  try {
    const r = await fetch(`${RAW}/index.json`, { next: { revalidate: 60 } });
    const d = r.ok ? ((await r.json()) as { volumes?: Vol[] }) : {};
    const volumes = (d.volumes ?? []).map((v) => ({
      ...v,
      base: `${RAW}/${v.id}/`,
    }));
    return Response.json(
      { volumes },
      {
        headers: {
          "Cache-Control": "public, s-maxage=60, stale-while-revalidate=120",
        },
      },
    );
  } catch {
    return Response.json({ volumes: [] });
  }
}
