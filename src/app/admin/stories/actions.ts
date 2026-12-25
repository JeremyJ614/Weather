"use server";

import { revalidatePath, updateTag } from "next/cache";
import { requireAdmin } from "@/lib/auth/admin-guard";
import { refreshWeatherNews, WEATHER_NEWS_TAG } from "@/lib/news/store";

const done = () => {
  updateTag(WEATHER_NEWS_TAG);
  revalidatePath("/admin/stories");
};

export type Op = "pin" | "unpin" | "hide" | "unhide" | "up" | "down";
const OPS = ["pin", "unpin", "hide", "unhide", "up", "down"];

/** One change to one story, or to all the picked ones. Up and down move a single pinned story. */
export async function curateStories(raw: string[], op: Op) {
  const { supabase } = await requireAdmin("news");
  const urls = [...new Set(raw)]
    .filter((u) => u.length <= 500 && /^https?:\/\//.test(u))
    .slice(0, 100);
  if (!urls.length || !OPS.includes(op)) return;
  const table = () => supabase.from("news_curation");
  if (op === "hide")
    await table().upsert(
      urls.map((url) => ({ url, action: "hide", position: 0 })),
    );
  else if (op === "unpin" || op === "unhide")
    await table().delete().in("url", urls);
  else {
    const { data: pins } = await table()
      .select("url, position")
      .eq("action", "pin")
      .order("position");
    const list = (pins ?? []).map((p) => p.url);
    if (op === "pin")
      await table().upsert(
        urls
          .filter((u) => !list.includes(u))
          .map((url, i) => ({
            url,
            action: "pin",
            position: list.length + i,
          })),
      );
    else {
      const i = list.indexOf(urls[0]);
      const j = op === "up" ? i - 1 : i + 1;
      if (i < 0 || j < 0 || j >= list.length) return;
      [list[i], list[j]] = [list[j], list[i]];
      await Promise.all(
        list.map((u, k) => table().update({ position: k }).eq("url", u)),
      );
    }
  }
  await supabase.rpc("log_admin", {
    p_action: `story_${op}`,
    p_target: urls.length > 1 ? `${urls.length} stories` : urls[0],
    ...(urls.length > 1 ? { p_detail: { urls } } : {}),
  });
  done();
}

export type RefreshState = { error?: string; message?: string } | null;

export async function refreshNow(): Promise<RefreshState> {
  const { supabase } = await requireAdmin("news");
  try {
    const r = await refreshWeatherNews();
    await supabase.rpc("log_admin", {
      p_action: "refresh_weather_news",
      p_target: `${r.saved} stories`,
    });
    done();
    return {
      message: `Collected ${r.saved} stories${r.failed.length ? `; unavailable: ${r.failed.join(", ")}` : ""}.`,
    };
  } catch (e) {
    return { error: `Collection failed: ${(e as Error).message}` };
  }
}
