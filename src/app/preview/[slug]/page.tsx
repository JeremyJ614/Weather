import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EVERY_PAGE } from "@/lib/nav/extras";
import { teaserFor } from "@/lib/nav/teaser";
import { pageMeta } from "@/lib/seo/site";
import { Lock } from "lucide-react";
import { NavIcon } from "@/components/NavIcon";
import { cheapestTier, money } from "@/lib/billing/plans";
import { getBilling, SELLABLE_SLUGS } from "@/lib/billing/server";
import BLURBS from "@/lib/nav/blurbs.json";
import s from "./Teaser.module.css";

export const dynamicParams = true;
export const revalidate = 86400;

export function generateStaticParams() {
  return EVERY_PAGE.filter((p) => p.slug && !p.adminOnly).map((p) => ({
    slug: p.slug,
  }));
}

type Props = { params: Promise<{ slug: string }> };
type Blurb = { title: string; description: string };

const blurb = (slug: string, label: string): Blurb =>
  (BLURBS as Record<string, Blurb>)[slug] ?? {
    title: label,
    description: `${label} on StormSync Weather, part of the Weather Center.`,
  };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const page = teaserFor((await params).slug);
  if (!page) return {};
  const b = blurb(page.slug, page.label);
  // Guests and crawlers get this teaser at the page's own URL (W8-3), so it is that page's
  // canonical and can rank; the full page stays behind sign in.
  return pageMeta(`/${page.slug}`, b.title, b.description);
}

/** What a members' page shows to anyone not signed in yet: the page's own words, its plan and a way in. */
export default async function Teaser({ params }: Props) {
  const { slug } = await params;
  const page = teaserFor(slug);
  if (!page) notFound();
  const b = blurb(slug, page.label);
  const tier = cheapestTier(await getBilling(), slug, SELLABLE_SLUGS);
  const next = encodeURIComponent(`/${slug}`);
  const from = `from=teaser&page=${slug}`;
  return (
    <main className={s.wrap} data-teaser>
      <div className={s.glow} aria-hidden />
      <div className={s.card}>
        <div className={s.badge} aria-hidden>
          <span className={s.ring} />
          <NavIcon name={page.icon} className="size-9" />
        </div>
        <p className={s.eyebrow}>StormSync Weather Center</p>
        <h1 className={`display ${s.title}`}>{b.title}</h1>
        <p className={s.desc}>{b.description}</p>
        <div className={s.plan}>
          <span className={s.lock} aria-hidden>
            <Lock className="size-4" />
          </span>
          {!tier || tier.month === 0 ? (
            <span>Free with an account. It opens the moment you sign up.</span>
          ) : (
            <span>
              Included in <b>{tier.name}</b> and up, from{" "}
              <b>{money(tier.month)}</b> a month. You can start free.
            </span>
          )}
        </div>
        <div className={s.actions}>
          <Link href={`/signup?next=${next}&${from}`} className={s.primary}>
            Open {page.label}
          </Link>
          <Link href={`/login?next=${next}`} className={s.ghost}>
            I have an account
          </Link>
        </div>
        <Link href={`/join?${from}`} className={s.plans}>
          See every plan
        </Link>
      </div>
    </main>
  );
}
