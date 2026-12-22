import type { Metadata } from "next";
import Link from "@/components/IntentLink";
import { Library, Search } from "lucide-react";
import { PageHero } from "@/components/ui/PageHero";
import { Morph } from "@/components/ui/Morph";
import { pageMeta } from "@/lib/seo/site";
import { search, shelves } from "@/lib/library/data";
import s from "../FreeLibrary.module.css";

export const generateMetadata = (): Metadata =>
  pageMeta(
    "/free-content-library",
    "Search the Free Content Library",
    "Search every article in the free weather school.",
    { noindex: true },
  );

/** Library search results: a server render of a GET form, so it works without JavaScript. */
export default async function LibrarySearch({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const q = ((await searchParams).q ?? "").trim().slice(0, 80);
  const all = shelves();
  const count = all.reduce((n, x) => n + x.articles.length, 0);
  const hits = q ? search(q) : [];
  const shelfName = new Map(all.map((x) => [x.slug, x.title]));
  return (
    <main className="mx-auto max-w-2xl px-4 pt-4 pb-28">
      <PageHero
        icon={<Library aria-hidden />}
        eyebrow={["Learn", `${count} articles`]}
        title="Search the library"
        subtitle="Every word of every article is searched."
      />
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
            defaultValue={q}
            placeholder={`Search ${count} articles`}
            aria-label="Search the library"
          />
          <button type="submit">Search</button>
        </form>
        <section className={s.results}>
          <p className={s.muted}>
            {q
              ? hits.length
                ? `${hits.length} article${hits.length === 1 ? "" : "s"} for “${q}”`
                : `Nothing in the library matches “${q}”. Try a broader word.`
              : "Type a word to search the library."}{" "}
            <Link href="/free-content-library">All shelves</Link>
          </p>
          <ul>
            {hits.map((h) => (
              <li key={h.slug}>
                <Link href={`/free-content-library/${h.slug}`}>
                  <small>{shelfName.get(h.section)}</small>
                  <Morph name={`lib-${h.slug}`}>
                    <b>{h.title}</b>
                  </Morph>
                  <span>{h.snippet}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </main>
  );
}
