import type { Metadata } from "next";
import { requireAdmin } from "@/lib/auth/admin-guard";
import { ALL_PAGES } from "@/lib/nav/registry";
import { CaptureForm } from "./CaptureForm";

export const metadata: Metadata = {
  title: "Page capture · Admin · StormSync Media",
};

/** Admin → Page capture: any page or TV screen as a picture, GIF or video, to download or share. */
export default async function CaptureAdmin({
  searchParams,
}: {
  searchParams: Promise<{ path?: string }>;
}) {
  await requireAdmin("capture");
  const { path } = await searchParams;
  // The page list has the homepage too ("/"); each address once.
  const pages = [
    { path: "/", label: "Homepage" },
    { path: "/tv?kiosk=1", label: "Weather Center TV (rotation)" },
    ...ALL_PAGES.map((p) => ({ path: `/${p.slug}`, label: p.label })),
  ].filter((p, i, all) => all.findIndex((q) => q.path === p.path) === i);
  return (
    <main className="mx-auto grid max-w-3xl grid-cols-[minmax(0,1fr)] gap-4 px-4 pt-6 pb-24">
      <section className="grid gap-2">
        <h1 className="display text-3xl text-accent">Page capture</h1>
        <p className="text-sm text-muted">
          Any page or TV screen as a picture, GIF or video. It&apos;s recorded
          in a real browser on GitHub (free), then ready to download or share
          here for two days.
        </p>
      </section>
      <CaptureForm pages={pages} initial={path} />
    </main>
  );
}
