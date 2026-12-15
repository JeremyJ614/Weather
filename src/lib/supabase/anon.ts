import "server-only";
import { publicEnv } from "@/lib/env";

type Opts = { revalidate?: number; tags?: string[] };

/**
 * A public read with the anon key and no cookies, through the data cache. Pages built from it are
 * the same for every visitor, so they can be served from the CDN instead of rendered per hit.
 */
async function call<T>(
  path: string,
  init: RequestInit,
  { revalidate = 3600, tags }: Opts,
): Promise<T | null> {
  const { supabaseUrl, supabaseAnonKey } = publicEnv();
  try {
    const r = await fetch(`${supabaseUrl}/rest/v1/${path}`, {
      ...init,
      headers: {
        apikey: supabaseAnonKey,
        "Content-Type": "application/json",
      },
      next: { revalidate, ...(tags && { tags }) },
      signal: AbortSignal.timeout(6000),
    });
    return r.ok ? ((await r.json()) as T) : null;
  } catch {
    return null;
  }
}

/** An RPC (`POST /rpc/name`) the public may call. */
export const anonRpc = <T>(
  name: string,
  args: Record<string, unknown> = {},
  o: Opts = {},
) => call<T>(`rpc/${name}`, { method: "POST", body: JSON.stringify(args) }, o);

/** A table read, e.g. `anonSelect("disaster_orgs", "select=a,b&status=eq.approved&order=sort")`. */
export const anonSelect = <T>(table: string, query: string, o: Opts = {}) =>
  call<T>(`${table}?${query}`, { method: "GET" }, o);
