import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ShareButton } from "@/components/ShareButton";
import { PageBlocks } from "@/features/pages/Blocks";
import { filled, words, type Pic } from "@/lib/pages/blocks";
import { ownPage } from "@/lib/pages/read";
import { pageMeta } from "@/lib/seo/site";

type Props = { params: Promise<{ slug: string }> };

/** Drawn when first asked for, then kept until the page is saved again. */
export const generateStaticParams = () => [];

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const page = await ownPage((await params).slug);
  if (!page) return { title: "StormSync Media" };
  const m = pageMeta(
    `/p/${page.slug}`,
    `${page.title} · StormSync Media`,
    page.blurb || words(page.blocks).slice(0, 155) || page.title,
  );
  const pic = page.blocks
    .map((b) => (b.pic ?? (b.pics as Pic[] | undefined)?.[0]) as Pic | null)
    .find(Boolean);
  return pic
    ? {
        ...m,
        openGraph: { ...m.openGraph, images: [pic.src] },
        twitter: { ...m.twitter, images: [pic.src] },
      }
    : m;
}

/** A page the owner built from blocks in Admin → Pages (upgrade 11.2, zzw7b:5). */
export default async function OwnPage({ params }: Props) {
  const page = await ownPage((await params).slug);
  if (!page) notFound();
  const named = page.blocks.find(filled)?.t === "hero";
  return (
    <main className="mx-auto w-full max-w-[1112px] px-4 pt-4 pb-28">
      {!named && (
        <h1 className="display mx-auto mb-8 max-w-[720px] pt-4 text-4xl text-accent">
          {page.title}
        </h1>
      )}
      <PageBlocks blocks={page.blocks} />
      <div className="mt-14 grid justify-items-center">
        <ShareButton title={page.title} />
      </div>
    </main>
  );
}
