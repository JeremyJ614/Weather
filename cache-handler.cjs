/**
 * Next's data cache kept in each server instance's memory (owner, 2026-12-16: Vercel's Runtime
 * Cache writes ran out). With no custom handler, every `fetch(..., { next: { revalidate } })`
 * answer is written to Vercel's Runtime Cache on each miss, and the free plan allows 200,000
 * writes a month shared by every project. This handler keeps the same answers in memory
 * instead: an instance that stays warm (Fluid compute) reuses them, a cold one fetches again,
 * and nothing is written to Vercel. Answers carrying a tag (admin settings, revalidated with
 * updateTag on save) live at most two minutes, so an admin change reaches every instance soon.
 * Pages and API routes keep their CDN caching (s-maxage, ISR) as before.
 */
const MAX_BYTES = 64 * 1024 * 1024;
const TAGGED_MS = 120_000;

/** key → { value, lastModified, tags, size } in insertion order (oldest first, for eviction). */
const store = new Map();
/** tag → when it was revalidated (ms). */
const revalidated = new Map();
let bytes = 0;

const sizeOf = (v) => {
  try {
    return JSON.stringify(v)?.length ?? 1024;
  } catch {
    return 1024;
  }
};

module.exports = class MemoryCacheHandler {
  constructor() {}

  async get(key, ctx) {
    const e = store.get(key);
    if (!e) return null;
    const tags = [...(e.tags || []), ...((ctx && ctx.tags) || [])];
    const soft = (ctx && ctx.softTags) || [];
    if (
      [...tags, ...soft].some((t) => (revalidated.get(t) || 0) > e.lastModified)
    ) {
      this.drop(key);
      return null;
    }
    if (tags.length && Date.now() - e.lastModified > TAGGED_MS) {
      this.drop(key);
      return null;
    }
    // Refresh its place in line: recently used entries are evicted last.
    store.delete(key);
    store.set(key, e);
    return { value: e.value, lastModified: e.lastModified };
  }

  async set(key, data, ctx) {
    this.drop(key);
    if (!data) return;
    const size = sizeOf(data);
    if (size > MAX_BYTES / 8) return;
    const tags = (ctx && ctx.tags) || (data && data.tags) || [];
    store.set(key, { value: data, lastModified: Date.now(), tags, size });
    bytes += size;
    for (const k of store.keys()) {
      if (bytes <= MAX_BYTES) break;
      this.drop(k);
    }
  }

  drop(key) {
    const e = store.get(key);
    if (!e) return;
    bytes -= e.size;
    store.delete(key);
  }

  async revalidateTag(tags) {
    const now = Date.now();
    for (const t of [].concat(tags || [])) revalidated.set(t, now);
  }

  resetRequestCache() {}
};
