import webpush from "web-push";
import { isJobsToken } from "@/lib/jobs/oidc";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { HQ_PRODUCTS, isHqProduct } from "@/lib/share/hq";

/**
 * POST {id} from the HQ share job on GitHub Actions (OIDC): tells a signed-in member their map
 * is ready with a web push, when they allow notifications.
 */
export async function POST(req: Request) {
  const token = req.headers.get("authorization")?.replace(/^Bearer /, "");
  if (!(await isJobsToken(token)))
    return new Response("Forbidden", { status: 403 });
  const { id } = (await req.json().catch(() => ({}))) as { id?: string };
  if (!id || !/^[0-9a-f-]{36}$/.test(id))
    return Response.json({ error: "id" }, { status: 400 });
  const db = supabaseAdmin();
  const { data: row } = await db
    .from("hq_shares")
    .select("user_id, product, kind, status, url")
    .eq("id", id)
    .maybeSingle();
  const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  if (!row?.user_id || row.status !== "done" || !row.url || !pub || !priv)
    return Response.json({ pushed: 0 });
  webpush.setVapidDetails("mailto:no-reply@send.sswx.space", pub, priv);
  const { data: subs } = await db
    .from("push_subscriptions")
    .select("endpoint, p256dh, auth")
    .eq("user_id", row.user_id);
  const what = isHqProduct(row.product)
    ? HQ_PRODUCTS[row.product].label
    : "map";
  let pushed = 0;
  for (const s of subs ?? []) {
    try {
      await webpush.sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
        JSON.stringify({
          title: "Your high-quality map is ready",
          body: `${what} · tap to open it`,
          url: row.url,
          tag: `hq:${id}`,
        }),
        { TTL: 6 * 3600 },
      );
      pushed++;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410)
        await db.from("push_subscriptions").delete().eq("endpoint", s.endpoint);
    }
  }
  return Response.json({ pushed });
}
