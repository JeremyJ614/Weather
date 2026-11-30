import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth/admin-guard";
import { cleanGlobes } from "@/lib/map/globes";
import { GlobesForm } from "./GlobesForm";

export const metadata: Metadata = { title: "Globes · Admin · StormSync Media" };

/** Admin → Globes (docs/13 §5.3): which globe shows where. */
export default async function GlobesAdmin() {
  const { supabase } = await requireAdmin("maps");
  const { data } = await supabase
    .from("app_config")
    .select("value")
    .eq("key", "globe_settings")
    .maybeSingle();
  return (
    <main className="mx-auto grid max-w-2xl grid-cols-[minmax(0,1fr)] gap-4 px-4 pt-6 pb-24">
      <h1 className="display text-3xl text-accent">Globes</h1>
      <p className="text-sm text-muted">
        Pick the globe for each place. Pulse colors are in Map &amp; data colors
        (Globe · Planet Pulse).
      </p>
      <GlobesForm slots={cleanGlobes(data?.value)} />
    </main>
  );
}
