import "server-only";
import { LOWER48 } from "@/lib/extremes/data";
import {
  BOX,
  buildGrid,
  topGusts,
  type Grid,
  type Gust,
  type Obs,
} from "./field";

const IEM =
  "https://mesonet.agron.iastate.edu/api/1/currents.json?networkclass=ASOS&country=US";
const title = (s: string) =>
  s.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());

type Row = {
  name: string;
  state: string;
  lat: number;
  lon: number;
  utc_valid: string | null;
  sknt: number | null;
  drct: number | null;
  gust: number | null;
  max_gust: number | null;
};
export type LiveWind = Grid & {
  at: string;
  stations: number;
  gusts: Gust[];
  box: readonly number[];
};

/** The wind from every airport station that reported in the last 90 minutes in the lower 48. */
export async function liveWind(now = Date.now()): Promise<LiveWind | null> {
  const r = await fetch(IEM, {
    headers: { "User-Agent": "SSWX Weather (weather.sswx.space)" },
    cache: "no-store",
    signal: AbortSignal.timeout(30000),
  }).catch(() => null);
  if (!r?.ok) return null;
  const { data } = (await r.json()) as { data: Row[] };
  const fresh = data.filter(
    (x) =>
      LOWER48.has(x.state) &&
      x.utc_valid &&
      now - Date.parse(x.utc_valid) < 90 * 60_000 &&
      x.lon > BOX[0] &&
      x.lon < BOX[2] &&
      x.lat > BOX[1] &&
      x.lat < BOX[3],
  );
  const obs: Obs[] = fresh
    .filter((x) => x.sknt != null && x.sknt >= 0 && x.sknt < 150)
    .map((x) => ({
      lon: x.lon,
      lat: x.lat,
      kt: x.sknt as number,
      // Calm or variable winds report no direction: treat them as the north, at the speed they have.
      dir: x.drct ?? 0,
      gustKt: x.gust != null && x.gust > 0 && x.gust < 200 ? x.gust : null,
      name: title(x.name),
      st: x.state,
    }));
  if (obs.length < 200) return null;
  return {
    ...buildGrid(obs),
    at: new Date(now).toISOString(),
    stations: obs.length,
    gusts: topGusts(obs),
    box: BOX,
  };
}
