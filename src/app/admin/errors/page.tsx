import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth/admin-guard";
import { ErrorList } from "./ErrorList";

export const metadata: Metadata = {
  title: "Error inbox · Admin · StormSync Media",
};

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-US", {
    timeZone: "America/Chicago",
    dateStyle: "medium",
    timeStyle: "short",
  });

export default async function Errors() {
  const { supabase } = await requireAdmin("errors");
  const { data: rows } = await supabase
    .from("client_errors")
    .select(
      "fingerprint, message, page, device, stack, count, first_seen, last_seen",
    )
    .order("last_seen", { ascending: false })
    .limit(100);
  return (
    <main className="mx-auto grid max-w-2xl grid-cols-[minmax(0,1fr)] gap-4 px-4 pt-6 pb-24">
      <div>
        <h1 className="display text-3xl text-accent">Error inbox</h1>
        <p className="mt-1 text-sm text-muted">
          Browser errors grouped by message and page, times in Central. Groups
          unseen for 30 days are cleared.
        </p>
      </div>
      <ErrorList
        rows={(rows ?? []).map((r) => ({
          ...r,
          first: when(r.first_seen),
          last: when(r.last_seen),
        }))}
      />
    </main>
  );
}
