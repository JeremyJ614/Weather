import { cookies } from "next/headers";
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { supabaseServer } from "@/lib/supabase/server";
import {
  HQ_PER_DAY,
  HQ_PRODUCTS,
  isHqProduct,
  type HqKind,
} from "@/lib/share/hq";
import { LIMITS, limited } from "@/lib/ratelimit";

/**
 * High-quality shares (Fix list #43 spec §17).
 *   POST {product, kind} → queues one (10 a day per person) → {id}
 *   GET ?id=…            → {status, url, error} for its owner
 * Members are known by their session; guests by a signed random id in a cookie. The file is
 * made on GitHub Actions (capture.yml, job hq), started at once when GITHUB_DISPATCH_TOKEN is
 * set and within a few minutes otherwise.
 */
const COOKIE = "sswx-hq";
const sign = (id: string) =>
  createHmac("sha256", process.env.SUPABASE_SERVICE_ROLE_KEY ?? "")
    .update(`hq:${id}`)
    .digest("base64url")
    .slice(0, 32);

async function owner(make: boolean) {
  const { data } = await (await supabaseServer()).auth.getUser();
  if (data.user) return { user_id: data.user.id, guest: null } as const;
  const jar = await cookies();
  const [id, mac] = (jar.get(COOKIE)?.value ?? "").split(".");
  if (
    id &&
    mac &&
    mac.length === 32 &&
    timingSafeEqual(Buffer.from(mac), Buffer.from(sign(id)))
  )
    return { user_id: null, guest: id } as const;
  if (!make) return null;
  const fresh = randomUUID();
  jar.set(COOKIE, `${fresh}.${sign(fresh)}`, {
    httpOnly: true,
    sameSite: "lax",
    secure: true,
    path: "/api/share",
    maxAge: 7 * 86400,
  });
  return { user_id: null, guest: fresh } as const;
}

export async function POST(req: Request) {
  const slow = limited(req, "share/hq", LIMITS.normal);
  if (slow) return slow;
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY)
    return Response.json({ error: "Not set up yet." }, { status: 503 });
  const b = (await req.json().catch(() => ({}))) as {
    product?: unknown;
    kind?: unknown;
  };
  if (!isHqProduct(b.product))
    return Response.json({ error: "Pick a map." }, { status: 400 });
  const kinds: readonly HqKind[] = HQ_PRODUCTS[b.product].kinds;
  if (!kinds.includes(b.kind as HqKind))
    return Response.json(
      { error: "Pick picture, GIF or video." },
      { status: 400 },
    );
  const who = (await owner(true))!;
  const db = supabaseAdmin();
  const since = new Date(Date.now() - 864e5).toISOString();
  const q = db
    .from("hq_shares")
    .select("id", { count: "exact", head: true })
    .gte("created_at", since);
  const { count } = await (who.user_id
    ? q.eq("user_id", who.user_id)
    : q.eq("guest", who.guest));
  if ((count ?? 0) >= HQ_PER_DAY)
    return Response.json(
      {
        error: `That's ${HQ_PER_DAY} high-quality maps today, the daily limit. More tomorrow.`,
      },
      { status: 429 },
    );
  const { data, error } = await db
    .from("hq_shares")
    .insert({ ...who, product: b.product, kind: b.kind })
    .select("id")
    .single();
  if (error || !data)
    return Response.json(
      { error: "It couldn't be queued. Try again." },
      { status: 500 },
    );
  const token = process.env.GITHUB_DISPATCH_TOKEN;
  if (token)
    await fetch("https://api.github.com/repos/JeremyJ614/Weather/dispatches", {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        accept: "application/vnd.github+json",
      },
      body: JSON.stringify({ event_type: "hq-share" }),
      signal: AbortSignal.timeout(8000),
    }).catch(() => {});
  return Response.json({ id: data.id, now: !!token });
}

export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get("id") ?? "";
  if (!/^[0-9a-f-]{36}$/.test(id))
    return Response.json({ error: "No such map." }, { status: 400 });
  const who = await owner(false);
  if (!who) return Response.json({ error: "No such map." }, { status: 404 });
  const q = supabaseAdmin()
    .from("hq_shares")
    .select("status, url, error, created_at")
    .eq("id", id);
  const { data } = await (
    who.user_id ? q.eq("user_id", who.user_id) : q.eq("guest", who.guest)
  ).maybeSingle();
  if (!data) return Response.json({ error: "No such map." }, { status: 404 });
  return Response.json(data, { headers: { "Cache-Control": "no-store" } });
}
