import type { MosquitoDay } from "./mosquito";

/**
 * The place's last 30 days of highs and lows, from the Regional Climate Centers' ACIS
 * (gridded for the lower 48, free and open to browsers, so it costs the server nothing).
 */
export async function lastMonth(
  lat: number,
  lon: number,
): Promise<MosquitoDay[]> {
  const day = (ago: number) =>
    new Date(Date.now() - ago * 86400_000).toISOString().slice(0, 10);
  return dailyRange(lat, lon, day(30), day(1));
}

/** Daily highs and lows (°F) from `sdate` to `edate` (YYYY-MM-DD); empty outside the lower 48. */
export async function dailyRange(
  lat: number,
  lon: number,
  sdate: string,
  edate: string,
): Promise<MosquitoDay[]> {
  // The grid covers the lower 48 only; anywhere else it answers with its nearest edge.
  if (!inGrid(lat, lon) || sdate > edate) return [];
  const r = await fetch("https://data.rcc-acis.org/GridData", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      loc: `${lon.toFixed(3)},${lat.toFixed(3)}`,
      sdate,
      edate,
      grid: "1",
      elems: "maxt,mint",
    }),
    signal: AbortSignal.timeout(15000),
  });
  if (!r.ok) return [];
  const j = (await r.json()) as { data?: [string, number, number][] };
  return (j.data ?? [])
    .filter(([, max, min]) => max > -900 && min > -900)
    .map(([date, max, min]) => ({ date, max, min }));
}

export const inGrid = (lat: number, lon: number) =>
  lat >= 24 && lat <= 50 && lon >= -125.5 && lon <= -66;
