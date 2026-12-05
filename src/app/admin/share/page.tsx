import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth/admin-guard";
import { cleanTv } from "@/lib/tv/settings";
import { LOOKS } from "@/lib/tv/share-pages";
import { SharePages } from "./SharePages";

export const metadata: Metadata = {
  title: "Share pages · Admin · StormSync Media",
};

/** Admin → Share pages (Fix list #44 B1). */
export default async function SharePagesAdmin() {
  const { supabase } = await requireAdmin("tv");
  const { data } = await supabase
    .from("app_config")
    .select("value")
    .eq("key", "tv_settings")
    .maybeSingle();
  const tv = cleanTv(data?.value);
  const looks: Record<string, string> = {};
  for (const id of Object.keys(LOOKS)) {
    const v = tv.scenes.find((x) => x.id === id)?.opt?.look;
    if (typeof v === "string") looks[id] = v;
  }
  return (
    <main className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] gap-4 px-4 pt-6 pb-24">
      <section className="grid gap-2">
        <h1 className="display text-3xl text-accent">Share pages</h1>
        <p className="text-sm text-muted">
          Any of these pages on its own, drawn the way Weather Center TV shows
          it, with only its title and legend (no tickers, widgets or TV
          buttons). Pick where it&apos;s going so nothing gets cut off, then
          copy the link or embed code, or make a picture or video of it.
        </p>
      </section>
      <SharePages looks={looks} />
    </main>
  );
}
