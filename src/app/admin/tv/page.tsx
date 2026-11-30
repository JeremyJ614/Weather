import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth/admin-guard";
import { cleanTv } from "@/lib/tv/settings";
import { TvAdmin } from "./TvAdmin";

export const metadata: Metadata = {
  title: "Weather Center TV · Admin · StormSync Media",
};

/** Admin → Weather Center TV (Fix it List #44). */
export default async function TvAdminPage() {
  const { supabase } = await requireAdmin("tv");
  const { data } = await supabase
    .from("app_config")
    .select("value")
    .eq("key", "tv_settings")
    .maybeSingle();
  return (
    <main className="mx-auto grid max-w-4xl grid-cols-[minmax(0,1fr)] gap-4 px-4 pt-6 pb-24">
      <section className="grid gap-2">
        <h1 className="display text-3xl text-accent">Weather Center TV</h1>
        <p className="text-sm text-muted">
          Which screens play, in what order and for how long; the transition
          between them; the ticker messages and partner logos; and where each
          widget sits. The TV plays on the homepage and full screen at{" "}
          <a
            href="/tv"
            target="_blank"
            rel="noopener"
            className="text-accent underline"
          >
            /tv
          </a>
          .
        </p>
      </section>
      <TvAdmin initial={cleanTv(data?.value)} />
    </main>
  );
}
