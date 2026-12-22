/**
 * One shared answer per key for `ms`, kept in this server instance (free limits, 2026-12-22).
 *
 * The CDN keeps a copy of each feed per region, but every region's miss lands on the same warm
 * instance (one function region), so they share one computation instead of each paying for its
 * own. A read that fails, or comes back empty, isn't kept.
 */
type Entry = { until: number; p: Promise<unknown> };
const store = new Map<string, Entry>();
const MAX = 400;

export function shared<T>(
  key: string,
  ms: number,
  make: () => Promise<T>,
): Promise<T> {
  const hit = store.get(key);
  if (hit && hit.until > Date.now()) return hit.p as Promise<T>;
  const p = make();
  store.delete(key);
  store.set(key, { until: Date.now() + ms, p });
  const drop = () => {
    if (store.get(key)?.p === p) store.delete(key);
  };
  p.then((v) => v == null && drop(), drop);
  // Oldest out first: a Map keeps the order things went in.
  for (const k of store.keys()) {
    if (store.size <= MAX) break;
    store.delete(k);
  }
  return p;
}
