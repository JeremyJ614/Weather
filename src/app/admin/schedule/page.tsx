import type { Metadata } from "next";
import { Page } from "@/components/admin/Dash";
import type { Item } from "@/features/admin/calendar/Calendar";
import { CalendarRoom } from "@/features/admin/calendar/Room";
import { requireAdmin } from "@/lib/auth/admin-guard";

export const metadata: Metadata = {
  title: "Post calendar · Admin · StormSync Media",
};

const ago = (days: number) => new Date(Date.now() - days * 864e5).toISOString();

/** Admin → Post calendar (upgrade 11.2, zzw7b:1): everything planned, by the day it goes out. */
export default async function PostCalendar() {
  const { supabase } = await requireAdmin("news");
  const since = ago(70);
  const [{ data: canNotify }, posts, polls] = await Promise.all([
    supabase.rpc("can_admin", { s: "notify" }),
    supabase
      .from("news_posts")
      .select("id, title, status, publish_at")
      .or(`status.eq.draft,publish_at.gte.${since}`)
      .order("updated_at", { ascending: false })
      .limit(300),
    supabase
      .from("polls")
      .select("id, question, starts_on, poll_votes(count)")
      .gte("starts_on", since.slice(0, 10))
      .limit(100),
  ]);
  const [members, notices] = canNotify
    ? await Promise.all([
        supabase
          .from("profiles")
          .select("id, first_name, last_name")
          .order("first_name"),
        supabase
          .from("notifications")
          .select("id, user_id, title, created_at")
          .gte("created_at", since)
          .not("sent_by", "is", null)
          .order("created_at", { ascending: false })
          .limit(300),
      ])
    : [null, null];
  const names = new Map(
    (members?.data ?? []).map((m) => [m.id, `${m.first_name} ${m.last_name}`]),
  );
  const items: Item[] = [
    ...(posts.data ?? []).map((p) => ({
      id: p.id,
      kind: "post" as const,
      title: p.title,
      at: p.status === "draft" ? null : p.publish_at,
    })),
    ...(notices?.data ?? []).map((n) => ({
      id: n.id,
      kind: "notice" as const,
      title: n.title,
      at: n.created_at,
      to: n.user_id ? (names.get(n.user_id) ?? "a removed member") : undefined,
    })),
    ...(polls.data ?? []).map((p) => ({
      id: p.id,
      kind: "poll" as const,
      title: p.question,
      at: p.starts_on,
      votes: (p.poll_votes as unknown as { count: number }[])[0]?.count ?? 0,
    })),
  ];
  return (
    <Page
      title="Post calendar"
      lead="News posts, notices and polls by the day they go out. Tap a day to add to it, or move something by tapping its new day."
    >
      <CalendarRoom
        items={items}
        members={
          canNotify ? [...names].map(([id, name]) => ({ id, name })) : null
        }
      />
    </Page>
  );
}
