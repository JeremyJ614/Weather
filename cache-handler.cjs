/**
 * Next's data cache kept in each server instance's memory (owner, 2026-12-16: Vercel's Runtime
 * Cache writes ran out). With no custom handler, every `fetch(..., { next: { revalidate } })`
 * answer is written to Vercel's Runtime Cache on each miss, and the free plan allows 200,000
 * writes a month shared by every project. This handler keeps the same answers in memory
 * instead: an instance that stays warm (Fluid compute) reuses them, a cold one fetches again,
 * and nothing is written to Vercel. Answers carrying a tag (admin settings, revalidated with
 * updateTag on save) live at most two minutes, so an admin change reaches every instance soon,
 * and are read again whenever a stored page is rebuilt: pages now last a day (free limits,
 * 2026-12-22), so one rebuilt by another instance must not keep the old setting that long.
 * API routes keep their CDN caching (s-maxage) as before.
 */
const MAX_BYTES = 64 * 1024 * 1024;
const TAGGED_MS = 120_000;

let work = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- a CommonJS file
  const m = require("next/dist/server/app-render/work-async-storage.external");
  work = m.workAsyncStorage;
} catch {
  /* Next moved it: tagged answers keep their two minutes. */
}
/** A stored page is being rebuilt right now (not during the build, which makes them all at once). */
const rebuilding = () =>
  process.env.NEXT_PHASE !== "phase-production-build" &&
  Boolean(work?.getStore()?.isStaticGeneration);

/** key → { value, lastModified, tags, size } in insertion order (oldest first, for eviction). */
const store = new Map();
/** tag → when it was revalidated (ms). */
const revalidated = new Map();
let bytes = 0;

const len = (x) =>
  typeof x === "string" || ArrayBuffer.isView(x) ? x.length : 0;
/** Roughly how big an entry is, from its parts (turning it all into text cost more CPU than the read). */
const sizeOf = (v) => {
  let n = 512 + len(v.html) + len(v.rscData) + len(v.body) + len(v.data?.body);
  if (v.segmentData instanceof Map)
    for (const b of v.segmentData.values()) n += len(b);
  return n;
};

module.exports = class MemoryCacheHandler {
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
    const age = Date.now() - e.lastModified;
    if (tags.length && (age > TAGGED_MS || (age > 5000 && rebuilding()))) {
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
