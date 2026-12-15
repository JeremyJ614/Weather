import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/lib/auth/admin-guard";
import { getColors } from "@/lib/colors/server";
import { getOutlook } from "@/lib/tropical/nhc";
import { TropicsGlobe } from "@/features/tropical/TropicsGlobe";

export const metadata: Metadata = {
  title: "3D tropics globe example · Admin · StormSync Media",
};
export const dynamic = "force-dynamic";

/**
 * W6-12's example for the owner (their note: "Need to see an example before approving"): the
 * live 3D tropics globe with today's real storms. Only admins can open it; it joins Tropical
 * Outlook once approved.
 */
export default async function TropicsGlobeExample() {
  await requireAdmin("maps");
  const colors = await getColors();
  const data = await getOutlook(colors).catch(() => null);
  return (
    <main className="mx-auto grid max-w-3xl grid-cols-[minmax(0,1fr)] gap-4 px-4 pt-6 pb-24">
      <section className="grid gap-2">
        <Link href="/admin/maps" className="text-sm text-muted">
          ← Maps &amp; Globes
        </Link>
        <h1 className="display text-3xl text-accent">
          3D tropics globe (example)
        </h1>
        <p className="text-sm text-muted">
          Your example for approval. The latest satellite wrapped on a globe
          (true color by day blended with infrared at night), NHC&apos;s cones,
          tracks and warnings on top, and each storm spinning. It flies to the
          strongest storm and slowly orbits it until you touch it. Only admins
          see this page; once you approve it goes on Tropical Outlook as a 3D
          globe view, with the flat map on low end phones.
        </p>
      </section>
      {data ? (
        <TropicsGlobe geo={data.geo} storms={data.storms} />
      ) : (
        <p className="text-sm text-muted">
          The National Hurricane Center did not answer just now.
        </p>
      )}
    </main>
  );
}
