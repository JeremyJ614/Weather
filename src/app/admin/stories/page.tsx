import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth/admin-guard";
import { rank, type Story } from "@/lib/news/feed";
import { Refresh } from "./Refresh";
import { StoryList, type StoryRow } from "./StoryList";

export const metadata: Metadata = {
  title: "Homepage stories · Admin · StormSync Media",
};

export default async function Stories() {
  const { supabase } = await requireAdmin("news");
  const [{ data: items }, { data: cur }] = await Promise.all([
    supabase
      .from("weather_news_items")
      .select("url, title, source, snippet, severity, published_at"),
    supabase.from("news_curation").select("url, action, position"),
  ]);
  const state = new Map((cur ?? []).map((c) => [c.url, c]));
  const pins = (cur ?? [])
    .filter((c) => c.action === "pin")
    .sort((a, b) => a.position - b.position)
    .map((c) => c.url);
  const ranked = rank((items ?? []) as Story[], 40, 40);
  const ordered = [
    ...pins.flatMap((u) => ranked.filter((s) => s.url === u)),
    ...ranked.filter((s) => !pins.includes(s.url)),
  ];
  let shown = 0;
  const rows = ordered.map((s): StoryRow => {
    const action = state.get(s.url)?.action;
    return {
      url: s.url,
      title: s.title,
      source: s.source,
      severity: s.severity,
      state: action === "pin" || action === "hide" ? action : null,
      home: action !== "hide" && ++shown <= 15,
    };
  });

  return (
    <main className="mx-auto grid max-w-2xl gap-4 px-4 pt-6 pb-24">
      <div>
        <h1 className="display text-3xl text-accent">Homepage stories</h1>
        <p className="mt-1 text-sm text-muted">
          Collected daily at 7 AM Eastern, most severe first. Pin to keep a
          story at the top, hide to drop it. The first 15 visible stories appear
          on the homepage.
        </p>
      </div>
      <Refresh />
      {!ordered.length && (
        <p className="text-muted">Nothing collected yet. Use “Collect now”.</p>
      )}
      <StoryList rows={rows} />
    </main>
  );
}
