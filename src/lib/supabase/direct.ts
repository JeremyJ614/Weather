import { publicEnv } from "@/lib/env";

/**
 * Small database calls the signed-in browser makes itself (free limits, 2026-12-22): the page
 * counter and the unread notices ran a server function each, on every page. The database checks
 * the same token and the same rules either way.
 */

/** The member's access token from the session cookie, or null when there is none that still works. */
export function sessionToken(cookies: string, url: string): string | null {
  const name = `sb-${new URL(url).hostname.split(".")[0]}-auth-token`;
  // A long session is split over name.0, name.1, …
  const parts = new Map(
    cookies.split("; ").map((c) => {
      const i = c.indexOf("=");
      return [c.slice(0, i), c.slice(i + 1)] as const;
    }),
  );
  let raw = parts.get(name) ?? "";
  if (!raw)
    for (let i = 0; parts.has(`${name}.${i}`); i++)
      raw += parts.get(`${name}.${i}`);
  if (!raw) return null;
  try {
    const text = raw.startsWith("base64-")
      ? new TextDecoder().decode(
          Uint8Array.from(
            atob(raw.slice(7).replace(/-/g, "+").replace(/_/g, "/")),
            (c) => c.charCodeAt(0),
          ),
        )
      : decodeURIComponent(raw);
    const s = JSON.parse(text) as {
      access_token?: string;
      expires_at?: number;
    };
    // One about to run out is left to the server, which renews the session as it answers.
    return s.access_token && (s.expires_at ?? 0) * 1000 > Date.now() + 60_000
      ? s.access_token
      : null;
  } catch {
    return null;
  }
}

/** Calls a database function as the member; `null` means ask our server instead. */
export async function rpcDirect<T>(
  fn: string,
  args: Record<string, unknown> = {},
): Promise<{ data: T } | null> {
  try {
    const { supabaseUrl, supabaseAnonKey } = publicEnv();
    const token = sessionToken(document.cookie, supabaseUrl);
    if (!token) return null;
    const r = await fetch(`${supabaseUrl}/rest/v1/rpc/${fn}`, {
      method: "POST",
      headers: {
        apikey: supabaseAnonKey,
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(args),
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) return null;
    const text = await r.text();
    return { data: (text ? JSON.parse(text) : null) as T };
  } catch {
    return null;
  }
}
