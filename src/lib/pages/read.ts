import { TAGGED } from "@/lib/cacheTimes";
import type { Block } from "./blocks";

export const PAGES_TAG = "own-pages";
export type OwnPage = {
  id: string;
  slug: string;
  title: string;
  blurb: string;
  blocks: Block[];
  updated_at: string;
};

const ask = async <T>(query: string): Promise<T[]> => {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return [];
  try {
    const r = await fetch(`${url}/rest/v1/site_pages?${query}`, {
      headers: { apikey: key },
      next: { revalidate: TAGGED, tags: [PAGES_TAG] },
    });
    return r.ok ? await r.json() : [];
  } catch {
    return [];
  }
};

/** A page that is live. Row security hides the rest, so a draft reads as not there. */
export const ownPage = async (slug: string): Promise<OwnPage | null> =>
  /^[a-z0-9-]{1,48}$/.test(slug)
    ? ((
        await ask<OwnPage>(
          `select=id,slug,title,blurb,blocks,updated_at&live=is.true&slug=eq.${slug}`,
        )
      )[0] ?? null)
    : null;

/** Every live page's address, for the sitemap. */
export const ownPages = () =>
  ask<{ slug: string; updated_at: string }>(
    "select=slug,updated_at&live=is.true&order=slug&limit=200",
  );
