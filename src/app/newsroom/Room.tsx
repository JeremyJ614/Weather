"use client";

import dynamic from "next/dynamic";
import { Lock } from "lucide-react";
import { Wait } from "@/components/ui/Wait";
import { useViewer } from "@/features/account/useViewer";
import { useDesign } from "@/features/designs/Designs";

// The studio (maps, boards, data) comes after the page itself is up.
const Newsroom = dynamic(
  () => import("@/features/newsroom/Newsroom").then((m) => m.Newsroom),
  {
    ssr: false,
    loading: () => <Wait as="map" h={330} say="Opening the studio" />,
  },
);

/** The studio, for whoever the owner has opened it to (Admin → Designs). */
export function Room() {
  const { isAdmin, pending } = useViewer();
  const open = useDesign("page-newsroom") === "everyone";
  if (open || isAdmin) return <Newsroom />;
  if (pending) return <Wait as="map" h={330} say="Opening the studio" />;
  return (
    <section className="panel grid justify-items-center gap-2 rounded-2xl p-6 text-center">
      <Lock className="size-7 text-accent" aria-hidden />
      <h2 className="font-display text-xl font-bold">
        The Newsroom isn&apos;t open yet
      </h2>
      <p className="text-sm text-muted">
        It is finished and being tried out. It will be in the menu the day it
        opens.
      </p>
    </section>
  );
}
