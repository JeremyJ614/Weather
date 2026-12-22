import { pointAlerts, pointUrl, type PointAlert } from "./point";

type Features = Parameters<typeof pointAlerts>[0];

/** The last answer, shared by everything on the page that asks within the minute. */
let last: { url: string; at: number; p: Promise<Features | null> } | null =
  null;

function nws(lat: number, lon: number): Promise<Features | null> {
  const url = pointUrl(lat, lon);
  if (last?.url === url && Date.now() - last.at < 45_000) return last.p;
  const p = fetch(url, {
    headers: { Accept: "application/geo+json" },
    signal: AbortSignal.timeout(15000),
  })
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => (d?.features as Features | undefined) ?? null)
    .catch(() => null);
  const mine = (last = { url, at: Date.now(), p });
  // Nobody waits a minute for a retry.
  p.then((f) => {
    if (!f && last === mine) last = null;
  });
  return p;
}

/**
 * What is in effect at a place, asked from the browser: NWS lets browsers ask it directly, so a
 * check every few minutes on every open phone costs our server nothing. If that is blocked, or
 * NWS had a moment, our own feed answers.
 */
async function ask<T>(
  lat: number,
  lon: number,
  read: (features: Features) => T,
  ours: string,
  pick: (d: never) => T,
): Promise<T | null> {
  const features = await nws(lat, lon);
  if (features) return read(features);
  return fetch(`${ours}?lat=${lat}&lon=${lon}`)
    .then(async (r) => (r.ok ? pick((await r.json()) as never) : null))
    .catch(() => null);
}

/** The ids of the alerts NWS lists for a place (zones included). */
export const alertIdsAt = async (lat: number, lon: number) =>
  (await ask(
    lat,
    lon,
    (f) => f.map((x) => x.properties.id),
    "/api/warnings/here",
    (d: { ids?: string[] }) => d.ids ?? [],
  )) ?? [];

/** The alerts in effect at a place in short form, or null when nobody answers. */
export const alertsHere = (lat: number, lon: number) =>
  ask(
    lat,
    lon,
    (f) => pointAlerts(f, lat, lon),
    "/api/warnings/point",
    (d: { alerts: PointAlert[] }) => d.alerts,
  );
