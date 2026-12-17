import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { NavIcon } from "@/components/NavIcon";
import { PageHero } from "@/components/ui/PageHero";
import { pageMeta } from "@/lib/seo/site";
import { getScreenPages, SCREEN_BASE, tabSrc } from "@/lib/screenPages";
import { ScreenTabs } from "./ScreenTabs";

/** Pages the owner made in Admin → Screen pages; a new one is drawn on its first visit, then kept. */
export const revalidate = 3600;
export async function generateStaticParams() {
  return (await getScreenPages()).map((p) => ({ slug: p.slug }));
}

const find = async (slug: string) =>
  (await getScreenPages()).find((p) => p.slug === slug);

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const p = await find((await params).slug);
  return p
    ? pageMeta(`${SCREEN_BASE}/${p.slug}`, p.title, p.blurb || p.title)
    : {};
}

export default async function ScreenPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const p = await find((await params).slug);
  if (!p) notFound();
  return (
    <main className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] gap-4 px-4 pt-4 pb-28">
      <PageHero
        icon={<NavIcon name={p.icon} />}
        eyebrow={["Weather Center TV", "Live"]}
        title={p.title}
        subtitle={p.blurb || undefined}
      />
      {p.tabs.length ? (
        <ScreenTabs
          tabs={p.tabs.map((t) => ({
            label: t.label,
            src: tabSrc(t),
            fit: t.fit,
          }))}
        />
      ) : (
        <p className="text-sm text-muted">This page has no screens yet.</p>
      )}
    </main>
  );
}
