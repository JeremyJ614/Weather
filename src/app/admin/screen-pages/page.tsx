import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth/admin-guard";
import { ICON_NAMES } from "@/components/NavIcon";
import { cleanScreenPages, SCREEN_PAGES_KEY } from "@/lib/screenPages";
import { ScreenPagesAdmin } from "./ScreenPagesAdmin";

export const metadata: Metadata = {
  title: "Screen pages · Admin · StormSync Media",
};
export const dynamic = "force-dynamic";

/** Admin → Screen pages: any Weather Center TV screen or Social Corner video as a page of the app. */
export default async function ScreenPagesPage() {
  const { supabase } = await requireAdmin("tv");
  const { data } = await supabase
    .from("app_config")
    .select("value")
    .eq("key", SCREEN_PAGES_KEY)
    .maybeSingle();
  return (
    <main className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] gap-4 px-4 pt-6 pb-24">
      <section className="grid gap-2">
        <h1 className="display text-3xl text-accent">Screen pages</h1>
        <p className="text-sm text-muted">
          Turn any Weather Center TV screen or Social Corner video into a page
          of the app. Put one screen on a page, or several under subtabs, each
          with its own map and shape. Pages you list show in the menus under
          Screens. In Jay&apos;s Social Corner, Add to a page sends a screen
          here exactly as you set it up there.
        </p>
      </section>
      <ScreenPagesAdmin
        first={cleanScreenPages(data?.value, new Set(ICON_NAMES))}
        icons={ICON_NAMES}
      />
    </main>
  );
}
