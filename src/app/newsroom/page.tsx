import type { Metadata } from "next";
import { Clapperboard, Lock } from "lucide-react";
import { PageHero } from "@/components/ui/PageHero";
import { requireAdmin } from "@/lib/auth/admin-guard";
import { Room } from "./Room";

// The owner's own studio (2026-12-26): checked on the server, so for anyone who isn't an admin
// this address is a plain "not found", the same as the admin panel.
export const metadata: Metadata = {
  title: "Newsroom",
  robots: { index: false, follow: false },
};

export default async function NewsroomPage() {
  await requireAdmin();
  return (
    <main className="mx-auto max-w-2xl px-4 pt-4 pb-28 min-[1000px]:max-w-6xl">
      <PageHero
        icon={<Clapperboard aria-hidden />}
        eyebrow={["NOAA MRMS · HRRR · NBM", "NWS · SPC · ACIS"]}
        title="Newsroom"
        subtitle="Build a TV weather forecast in minutes. Twenty broadcast graphics made from live data, a script written from the same numbers, and a teleprompter to read it from."
      />
      <p className="mb-3 flex items-center gap-2 text-sm text-muted">
        <Lock className="size-4 shrink-0 text-accent" aria-hidden />
        Only you and your admins can open this page.
      </p>
      <Room />
    </main>
  );
}
