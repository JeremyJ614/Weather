import { Breadcrumbs } from "@/components/seo/Breadcrumbs";
import type { Metadata } from "next";
import { seoMeta } from "@/lib/seo/copy";
import Link from "next/link";
import { Library, Search } from "lucide-react";
import { ModuleOff } from "@/components/ops/ModuleOff";
import { FrontDoorCta } from "@/features/account/FrontDoorCta";
import { PageHero } from "@/components/ui/PageHero";
import { getSiteDefaults } from "@/lib/settings";
import { SOURCE, shelves } from "@/lib/library/data";
import s from "./FreeLibrary.module.css";
import { Morph } from "@/components/ui/Morph";

export const generateMetadata = (): Promise<Metadata> =>
  seoMeta(
    "/free-content-library",
    "Free Content Library",
    "A whole weather school, every word readable here: no paywall, and no trip to someone else's website to finish the paragraph.",
  );

// The shelves are the same for everyone: served from the CDN. Search results live on /search.
export const revalidate = 3600;

/**
 * The reading room: NOAA JetStream's whole weather school, readable here. Search is a GET
 * form to /free-content-library/search, which is a server render, so it needs no JavaScript.
 */
export default async function FreeContentLibrary() {
  const { disabled } = await getSiteDefaults();
  const all = shelves();
  const count = all.reduce((n, x) => n + x.articles.length, 0);
  return (
    <main className="mx-auto max-w-2xl px-4 pt-4 pb-28">
      <Breadcrumbs trail={[{ name: "Free Content Library" }]} />
      <PageHero
        icon={<Library aria-hidden />}
        eyebrow={["Learn", `${count} articles`, `${all.length} shelves`]}
        title="Free Content Library"
        subtitle="A whole weather school, every word readable here: no paywall, and no trip to someone else's website to finish the paragraph."
      />
      <FrontDoorCta what="the Free Content Library" />
      {disabled.includes("library") ? (
        <ModuleOff label="Free Content Library" />
      ) : (
        <div className="grid gap-4">
          <form
            action="/free-content-library/search"
            className={s.search}
            role="search"
          >
            <Search aria-hidden />
            <input
              type="search"
              name="q"
              placeholder={`Search ${count} articles`}
              aria-label="Search the library"
            />
            <button type="submit">Search</button>
          </form>
          <nav className={s.catalogue} aria-label="Shelves">
            {all.map((x) => (
              <a key={x.slug} href={`#${x.slug}`}>
                {x.title}
                <small>{x.articles.length}</small>
              </a>
            ))}
          </nav>
          {all.map((x) => (
            <section key={x.slug} id={x.slug} className={s.shelf}>
              <header>
                <h2>{x.title}</h2>
                <p>{x.blurb}</p>
              </header>
              <ul>
                {x.articles.map((a) => (
                  <li key={a.slug}>
                    <Link href={`/free-content-library/${a.slug}`}>
                      <Morph name={`lib-${a.slug}`}>
                        <b>{a.title}</b>
                      </Morph>
                      <span>{a.summary}</span>
                      <small>{a.reading_minutes} min read</small>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          <p className={s.foot}>
            Converted from{" "}
            <a href={SOURCE.home} target="_blank" rel="noreferrer">
              {SOURCE.name}
            </a>
            . {SOURCE.licence}. StormSync Media is not affiliated with NOAA;
            every article links its original.
          </p>
        </div>
      )}
    </main>
  );
}
