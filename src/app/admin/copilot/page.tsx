import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth/admin-guard";
import { Chat } from "./Chat";

export const metadata: Metadata = {
  title: "Copilot · Admin · StormSync Media",
};
export const dynamic = "force-dynamic";

/** Admin → Copilot (F9): "What broke today?" answered from the site's last 24 hours. */
export default async function Copilot() {
  const { supabase, isFounder } = await requireAdmin("ops");
  const { data } = isFounder
    ? await supabase
        .from("copilot_messages")
        .select("role, body")
        .order("created_at", { ascending: true })
        .limit(40)
    : { data: [] };
  return (
    <main className="mx-auto grid max-w-2xl grid-cols-[minmax(0,1fr)] gap-4 px-4 pt-6 pb-24">
      <section className="grid gap-2">
        <h1 className="display text-3xl text-accent">Copilot</h1>
        <p className="text-sm text-muted">
          Ask what broke today. It reads the last 24 hours of front-end errors,
          AI usage, storage and failed scheduled jobs, then explains in plain
          words. It never changes anything.
        </p>
      </section>
      {isFounder ? (
        <Chat messages={data ?? []} />
      ) : (
        <p className="text-sm text-muted">The Copilot is for the Founder.</p>
      )}
    </main>
  );
}
