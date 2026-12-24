import "server-only";
import type { Metadata } from "next";
import { pageMeta } from "./site";
import { TAGGED } from "@/lib/cacheTimes";

/**
 * Search titles and descriptions written for each public page (F9, `seo_copy`), read through
 * the shared data cache. A page with none, or a noindex page, keeps its own words.
 */
export const SEO_TAG = "seo-copy";
/** One page's own copy, so the nightly writer refreshes that page and no other. */
export const seoTag = (path: string) => `seo:${path}`;

type Row = { title: string; description: string };

async function copyFor(path: string): Promise<Row | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  try {
    const r = await fetch(
      `${url}/rest/v1/seo_copy?select=title,description&path=eq.${encodeURIComponent(path)}`,
      {
        headers: { apikey: key },
        next: { revalidate: TAGGED, tags: [SEO_TAG, seoTag(path)] },
        signal: AbortSignal.timeout(4000),
      },
    );
    if (!r.ok) return null;
    return ((await r.json()) as Row[])[0] ?? null;
  } catch {
    return null;
  }
}

/** pageMeta with the written title and description when there are some. */
export async function seoMeta(
  path: string,
  title: string,
  description: string,
  opts: Parameters<typeof pageMeta>[3] = {},
): Promise<Metadata> {
  if (opts.noindex) return pageMeta(path, title, description, opts);
  const c = await copyFor(path);
  return pageMeta(path, c?.title ?? title, c?.description ?? description, opts);
}
