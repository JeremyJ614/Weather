"use client";

import Link from "@/components/IntentLink";
import { memo, useCallback, useDeferredValue, useMemo, useState } from "react";
import { Link2, Search, X } from "lucide-react";
import { CATEGORIES, TERMS, termIds } from "@/lib/glossary/terms";
import dynamic from "next/dynamic";
import { DIAGRAM_TERMS } from "@/features/library/diagrams/list";
import s from "./Glossary.module.css";

// Animated diagrams for the most searched terms (W5-16), split out of the page bundle.
const Diagram = dynamic(
  () => import("@/features/library/diagrams/Diagrams").then((m) => m.Diagram),
  { ssr: false },
);

const IDS = termIds();

const SORTED = TERMS.map((t, i) => ({ ...t, id: IDS[i] })).sort((a, b) =>
  a.term.localeCompare(b.term, "en", { sensitivity: "base" }),
);

const NONE = {};

/** The list itself, redrawn only when what it lists changes. */
const Terms = memo(function Terms({
  list,
  copied,
  share,
  pick,
  reads,
}: {
  list: typeof SORTED;
  copied: string | null;
  share: (id: string) => void;
  pick: (category: string) => void;
  reads: Record<string, { href: string; title: string }>;
}) {
  return (
    <ul className="grid gap-2">
      {list.map((t, i) => {
        const first =
          i === 0 ||
          list[i - 1].term[0].toUpperCase() !== t.term[0].toUpperCase();
        return (
          <li key={t.id} id={t.id} className={s.term}>
            {first && (
              <span
                id={`letter-${t.term[0].toUpperCase()}`}
                className={s.anchor}
              />
            )}
            <header>
              <span>
                <b>{t.term}</b>
                {t.full !== t.term && <small>{t.full}</small>}
              </span>
              <button
                type="button"
                onClick={() => share(t.id)}
                aria-label={`Copy a link to ${t.term}`}
              >
                <Link2 className="size-4" />
                {copied === t.id && <em>Copied</em>}
              </button>
            </header>
            {DIAGRAM_TERMS.has(t.term) ? (
              <div className={s.withFig}>
                <p>{t.desc}</p>
                <Diagram term={t.term} />
              </div>
            ) : (
              <p>{t.desc}</p>
            )}
            <footer>
              <button type="button" onClick={() => pick(t.category)}>
                {t.category}
              </button>
              {t.unit && t.unit !== "dimensionless" && (
                <span>Unit: {t.unit}</span>
              )}
              {reads[t.id] && (
                <Link href={reads[t.id].href} className={s.read}>
                  Read: {reads[t.id].title}
                </Link>
              )}
            </footer>
          </li>
        );
      })}
    </ul>
  );
});

/** Weather Glossary: search, filter by topic, jump by letter, link any term. */
export function GlossaryView({
  reads = NONE,
}: {
  /** For a term's anchor id: the library article that explains it best. */
  reads?: Record<string, { href: string; title: string }>;
}) {
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  // Typing stays instant: the long list below catches up a moment later.
  const say = useDeferredValue(q);
  const list = useMemo(() => {
    const n = say.trim().toLowerCase();
    return SORTED.filter(
      (t) =>
        (!cat || t.category === cat) &&
        (!n ||
          [t.term, t.full, t.desc, t.category].some((x) =>
            x.toLowerCase().includes(n),
          )),
    );
  }, [say, cat]);
  const letters = [...new Set(list.map((t) => t.term[0].toUpperCase()))];
  const share = useCallback((id: string) => {
    const url = `${location.origin}${location.pathname}#${id}`;
    navigator.clipboard?.writeText(url).then(
      () => {
        setCopied(id);
        setTimeout(() => setCopied(null), 1500);
      },
      () => {},
    );
  }, []);
  return (
    <div className="grid gap-4">
      <label className={s.search}>
        <Search className="size-4 flex-none" aria-hidden />
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={`Search ${TERMS.length} terms`}
          aria-label="Search the glossary"
        />
        {q && (
          <button
            type="button"
            onClick={() => setQ("")}
            aria-label="Clear search"
          >
            <X className="size-4" />
          </button>
        )}
      </label>
      <div className={s.pills} role="group" aria-label="Topic">
        {[null, ...CATEGORIES].map((c) => (
          <button
            key={c ?? "all"}
            type="button"
            aria-pressed={c === cat}
            onClick={() => setCat(c)}
          >
            {c ?? "All topics"}
          </button>
        ))}
      </div>
      {letters.length > 1 && (
        <nav className={s.az} aria-label="Jump to letter">
          {letters.map((l) => (
            <a key={l} href={`#letter-${l}`}>
              {l}
            </a>
          ))}
        </nav>
      )}
      <p className={s.muted}>
        {list.length} {list.length === 1 ? "term" : "terms"}
        {cat ? ` in ${cat}` : ""}
        {q ? ` matching "${q}"` : ""}
      </p>
      {list.length ? (
        <Terms
          list={list}
          copied={copied}
          share={share}
          pick={setCat}
          reads={reads}
        />
      ) : (
        <p className={s.card}>
          No term matches that. Try a shorter word, or clear the topic filter.
        </p>
      )}
    </div>
  );
}
