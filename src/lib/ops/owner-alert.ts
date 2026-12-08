import "server-only";
import webpush from "web-push";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { OWNER_EMAIL } from "@/lib/help/alert";

const FROM = "StormSync Media <no-reply@send.sswx.space>";

/**
 * Tells the owner something needs them (a feed that stays down, a feed back up): a notice in
 * the app and a push to the founders' devices, and an email to the owner. Never throws; each
 * channel is tried on its own, so one failing never silences the others.
 */
export async function alertOwner(m: {
  title: string;
  lines: string[];
  url: string;
  tag: string;
  level?: "info" | "warning" | "alert";
}) {
  const db = supabaseAdmin();
  const body = m.lines.join("\n");
  const jobs: Promise<unknown>[] = [];
  try {
    const { data: roles } = await db
      .from("user_roles")
      .select("user_id")
      .eq("role", "founder");
    const ids = [...new Set((roles ?? []).map((r) => r.user_id as string))];
    if (ids.length) {
      jobs.push(
        Promise.resolve(
          db.from("notifications").insert(
            ids.map((user_id) => ({
              user_id,
              level: m.level ?? "warning",
              title: m.title.slice(0, 80),
              body: m.lines[0]?.slice(0, 400) ?? "",
            })),
          ),
        ),
      );
      const pub = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
      const priv = process.env.VAPID_PRIVATE_KEY;
      if (pub && priv) {
        webpush.setVapidDetails("mailto:no-reply@send.sswx.space", pub, priv);
        const { data: subs } = await db
          .from("push_subscriptions")
          .select("endpoint, p256dh, auth")
          .in("user_id", ids);
        for (const s of subs ?? [])
          jobs.push(
            webpush.sendNotification(
              {
                endpoint: s.endpoint,
                keys: { p256dh: s.p256dh, auth: s.auth },
              },
              JSON.stringify({
                title: m.title,
                body: m.lines[0] ?? "",
                url: m.url,
                tag: m.tag,
              }),
              { TTL: 6 * 3600 },
            ),
          );
      }
    }
  } catch {}
  const key = process.env.RESEND_API_KEY;
  if (key)
    jobs.push(
      fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: FROM,
          to: OWNER_EMAIL,
          subject: m.title.slice(0, 150),
          text: `${body}\n\nhttps://weather.sswx.space${m.url}`,
        }),
        signal: AbortSignal.timeout(8000),
      }),
    );
  await Promise.allSettled(jobs);
}
