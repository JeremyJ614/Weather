import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth/admin-guard";
import { cleanTv } from "@/lib/tv/settings";
import { DEFAULT_KIT } from "@/lib/social/kit";
import { LOOKS } from "@/lib/tv/share-pages";
import { SocialCorner } from "./SocialCorner";
import { listRenders } from "./jobs";

export const metadata: Metadata = {
  title: "Jay's Social Corner · Admin · StormSync Media",
};

/** Admin → Jay's Social Corner: every Weather Center TV page as a picture, GIF or video. */
export default async function SocialAdmin() {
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
  const jobs = await listRenders().catch(() => []);
  return (
    <main className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] gap-4 px-4 pt-6 pb-24">
      <section className="grid gap-2">
        <h1 className="display text-3xl text-accent">
          Jay&apos;s Social Corner
        </h1>
        <p className="text-sm text-muted">
          Every Weather Center TV page, live and updating on its own. Pick a
          page, a size, a map view and a basemap, then make a picture, GIF or
          video at up to 2160 pixels wide. Pictures come in seconds on your
          device. GIFs and videos are made on a server by default, so they
          finish even if you close the app, and wait two hours to download.
        </p>
      </section>
      <SocialCorner
        looks={looks}
        jobs={jobs}
        brandKit={tv.brand ?? DEFAULT_KIT}
      />
    </main>
  );
}
