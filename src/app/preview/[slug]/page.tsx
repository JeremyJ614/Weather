import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EVERY_PAGE } from "@/lib/nav/extras";
import { teaserFor } from "@/lib/nav/teaser";

export const dynamicParams = true;
export const revalidate = 86400;

export function generateStaticParams() {
  return EVERY_PAGE.filter((p) => p.slug && !p.adminOnly).map((p) => ({
    slug: p.slug,
  }));
}

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const page = teaserFor((await params).slug);
  if (!page) return {};
  const desc = `${page.label} on StormSync Weather. Sign up free to open it.`;
  return {
    title: page.label,
    description: desc,
    // The real page is the members' one; the teaser only exists for link previews.
    robots: { index: false, follow: true },
    alternates: { canonical: "/" },
    openGraph: {
      title: `${page.label} · StormSync Weather`,
      description: desc,
    },
  };
}

/** What a shared link to a members' page shows to a chat app or a visitor who isn't signed in yet. */
export default async function Teaser({ params }: Props) {
  const { slug } = await params;
  const page = teaserFor(slug);
  if (!page) notFound();
  return (
    <main className="mx-auto grid max-w-xl gap-4 px-4 pt-24 pb-28 text-center">
      <p className="text-xs font-bold tracking-[0.3em] text-accent uppercase">
        StormSync Weather
      </p>
      <h1 className="display text-3xl text-text">{page.label}</h1>
      <p className="text-muted">
        {page.label} is part of the Weather Center. It is free to sign up, and
        the page opens right after.
      </p>
      <Link
        href={`/?join=${encodeURIComponent(`/${slug}`)}`}
        className="mx-auto inline-flex min-h-11 items-center rounded-xl border border-[var(--lit-line)] px-6 font-bold text-accent"
      >
        Open {page.label}
      </Link>
    </main>
  );
}
