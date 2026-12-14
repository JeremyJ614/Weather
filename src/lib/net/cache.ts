/**
 * How a server fetch of per-place data is cached (Vercel limits, 2026-12-14).
 *
 * Every `next: { revalidate }` fetch is a Vercel Runtime Cache write each time its key is
 * missing or stale, and the free plan allows 200,000 writes a month. Data keyed by a place
 * (or a time window ending now) is rarely asked for again within its lifetime, so caching it
 * there was almost all writes and few reads. The API routes that serve it already set
 * `Cache-Control: s-maxage`, so the CDN keeps the answer and repeats never reach the
 * function. Anything refreshed within six hours skips the runtime cache; slow-changing
 * lookups (a place's NWS grid point, a ZIP code) are read again often and stay cached.
 */
export function placeCache(
  revalidate: number,
): { cache: "no-store" } | { next: { revalidate: number } } {
  return revalidate < 6 * 3600
    ? { cache: "no-store" }
    : { next: { revalidate } };
}
