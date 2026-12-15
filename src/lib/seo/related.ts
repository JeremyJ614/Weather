import "server-only";
import { TERMS, termIds } from "@/lib/glossary/terms";
import { libraryIndex } from "@/lib/library/data";

export type RelatedItem = {
  href: string;
  title: string;
  kind: "Library" | "Glossary" | "News";
  blurb: string;
};

/** Short terms (LI, CIN, SR) would match ordinary words, so only terms of four letters or more are used. */
const esc = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

type Doc = {
  slug: string;
  section: string;
  title: string;
  summary: string;
  terms: Set<number>;
};

let built: {
  docs: Doc[];
  idf: number[];
  ids: string[];
  match: (RegExp | null)[];
} | null = null;

/** The topic map: which glossary terms each library article talks about, weighted by how rare the term is. */
function index() {
  if (built) return built;
  const ids = termIds();
  const match = TERMS.map((t) =>
    t.term.length >= 4
      ? new RegExp(`(?<![a-z0-9])${esc(t.term.toLowerCase())}(?![a-z0-9])`)
      : null,
  );
  const docs: Doc[] = libraryIndex().map((a) => ({
    slug: a.slug,
    section: a.section,
    title: a.title,
    summary: a.summary,
    terms: new Set(match.flatMap((r, i) => (r && r.test(a.text) ? [i] : []))),
  }));
  const df = TERMS.map((_, i) => docs.filter((d) => d.terms.has(i)).length);
  const idf = df.map((n) => (n ? Math.log(1 + docs.length / n) : 0));
  // A term in a third of all articles ties nothing together.
  df.forEach((n, i) => {
    if (n > docs.length / 3) idf[i] = 0;
  });
  built = { docs, idf, ids, match };
  return built;
}

const score = (a: Set<number>, b: Set<number>, idf: number[]) => {
  let n = 0;
  for (const i of a) if (b.has(i)) n += idf[i];
  return n;
};

const asArticle = (d: Doc): RelatedItem => ({
  href: `/free-content-library/${d.slug}`,
  title: d.title,
  kind: "Library",
  blurb: d.summary,
});

function termItems(terms: Set<number>, take: number): RelatedItem[] {
  const { idf, ids } = index();
  return [...terms]
    .filter((i) => idf[i] > 0)
    .sort((x, y) => idf[y] - idf[x])
    .slice(0, take)
    .map((i) => ({
      href: `/weather-glossary#${ids[i]}`,
      title:
        TERMS[i].full === TERMS[i].term
          ? TERMS[i].term
          : `${TERMS[i].term}: ${TERMS[i].full}`,
      kind: "Glossary" as const,
      blurb:
        TERMS[i].desc.length > 140
          ? `${TERMS[i].desc.slice(0, 137).trimEnd()}…`
          : TERMS[i].desc,
    }));
}

/** Five pages for a library article: three articles on the same ideas and two glossary terms it uses. */
export function relatedToArticle(slug: string): RelatedItem[] {
  const { docs, idf } = index();
  const me = docs.find((d) => d.slug === slug);
  if (!me) return [];
  const arts = docs
    .filter((d) => d.slug !== slug)
    .map((d) => ({
      d,
      v: score(me.terms, d.terms, idf) + (d.section === me.section ? 0.5 : 0),
    }))
    .sort((a, b) => b.v - a.v)
    .slice(0, 3)
    .map((x) => asArticle(x.d));
  return [...arts, ...termItems(me.terms, 2)].slice(0, 5);
}

/** Five pages for any text (a news story): the library articles and glossary terms it shares the most ideas with. */
export function relatedToText(text: string): RelatedItem[] {
  const { docs, idf, match } = index();
  const low = text.toLowerCase();
  const mine = new Set(match.flatMap((r, i) => (r && r.test(low) ? [i] : [])));
  if (!mine.size) return [];
  const arts = docs
    .map((d) => ({ d, v: score(mine, d.terms, idf) }))
    .filter((x) => x.v > 0)
    .sort((a, b) => b.v - a.v)
    .slice(0, 3)
    .map((x) => asArticle(x.d));
  return [...arts, ...termItems(mine, 2)].slice(0, 5);
}

/** For each glossary entry, the one library article that explains it best (by anchor id). */
export function readsForTerms(): Record<
  string,
  { href: string; title: string }
> {
  const { docs, ids } = index();
  const out: Record<string, { href: string; title: string }> = {};
  TERMS.forEach((t, i) => {
    const re = index().match[i];
    if (!re) return;
    // Title hits first, then the article that uses the term most.
    const hit =
      docs.find((d) => re.test(d.title.toLowerCase())) ??
      docs
        .filter((d) => d.terms.has(i))
        .sort((a, b) => a.terms.size - b.terms.size)[0];
    if (hit)
      out[ids[i]] = {
        href: `/free-content-library/${hit.slug}`,
        title: hit.title,
      };
  });
  return out;
}
