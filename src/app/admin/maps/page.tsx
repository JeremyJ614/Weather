import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth/admin-guard";
import { cleanMapSettings } from "@/lib/map/settings";
import { MapsForm } from "./MapsForm";

export const metadata: Metadata = {
  title: "Maps · Admin · StormSync Media",
};

/** Admin → Maps (docs/13 §2.8): app default, a map per page, accent follow. */
export default async function MapsAdmin() {
  const { supabase } = await requireAdmin("maps");
  const { data } = await supabase
    .from("app_config")
    .select("value")
    .eq("key", "map_settings")
    .maybeSingle();
  return (
    <main className="mx-auto grid max-w-2xl grid-cols-[minmax(0,1fr)] gap-4 px-4 pt-6 pb-24">
      <section className="grid gap-2">
        <h1 className="display text-3xl text-accent">Maps</h1>
        <p className="text-sm text-muted">
          One default map for the whole app, and a different one for any page
          that should look its own way. Visitors can still switch maps on any
          map; this sets where they start. Each map&apos;s colors are in Map
          &amp; data colors.
        </p>
      </section>
      <MapsForm settings={cleanMapSettings(data?.value)} />
    </main>
  );
}
