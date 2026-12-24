"use client";

import {
  memo,
  useDeferredValue,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useUrlParam } from "@/lib/client/useUrlParam";
import Link from "@/components/IntentLink";
import {
  ArrowUpRight,
  Bell,
  ChevronDown,
  CloudLightning,
  CreditCard,
  LayoutGrid,
  Rocket,
  Search,
  Shield,
  Smartphone,
  Sparkles,
  Users,
  Wrench,
} from "lucide-react";
import { answerParts, type Faq, type FaqItem } from "@/lib/help/faq";
import s from "./Faq.module.css";

function Answer({ a }: { a: string }) {
  return answerParts(a).map((p, i) => (
    <p key={i}>
      {p.map((x, k) =>
        "href" in x ? (
          x.href.startsWith("/") ? (
            <Link key={k} href={x.href}>
              {x.text}
            </Link>
          ) : (
            <a key={k} href={x.href} target="_blank" rel="noreferrer">
              {x.text}
            </a>
          )
        ) : (
          x.text
        ),
      )}
    </p>
  ));
}

/** An icon per topic, picked from the tab's own words (any tab the owner adds gets one). */
const ICONS: [RegExp, typeof Bell][] = [
  [/start|basic/, Rocket],
  [/install|phone/, Smartphone],
  [/plan|bill|pay|price/, CreditCard],
  [/weather|data/, CloudLightning],
  [/page|feature/, LayoutGrid],
  [/alert|notif/, Bell],
  [/account|privacy/, Shield],
  [/trouble|fix|help/, Wrench],
  [/about|us\b|team/, Users],
  [/product|sswx/, Sparkles],
];
const iconFor = (title: string) =>
  ICONS.find(([r]) => r.test(title.toLowerCase()))?.[1] ?? Sparkles;

/** SSWX Products: each answer becomes a card with its link as the button. */
function Product({ it, n }: { it: FaqItem; n: number }) {
  const parts = answerParts(it.a);
  const link = parts.flat().find((x) => "href" in x) as
    { text: string; href: string } | undefined;
  const text = parts
    .map((p) => p.map((x) => ("href" in x ? "" : x.text)).join(""))
    .filter((t) => t.trim())
    .join(" ");
  return (
    <article className={s.product} style={{ ["--i" as string]: n }}>
      <i className={s.productGlow} aria-hidden />
      <small>SSWX Product</small>
      <h3>{it.q}</h3>
      <p>{text}</p>
      {link && (
        <a href={link.href} target="_blank" rel="noreferrer">
          {link.href.replace(/^https?:\/\//, "")}
          <ArrowUpRight aria-hidden />
        </a>
      )}
    </article>
  );
}

const Item = memo(function Item({ it, n }: { it: FaqItem; n?: number }) {
  return (
    <details className={s.item}>
      <summary>
        {n !== undefined && (
          <b className={s.num}>{String(n).padStart(2, "0")}</b>
        )}
        <span>{it.q}</span>
        <ChevronDown aria-hidden />
      </summary>
      <div className={s.answer}>
        <Answer a={it.a} />
      </div>
    </details>
  );
});

/** Words that mean someone is looking for the install guides. */
const INSTALL_WORDS =
  /install|iphone|ipad|android|apk|home ?screen|download|app file|play store|app store/;

/**
 * Tabs across the top, each with its categories; a search looks through every tab. `guide`
 * is the built-in install guide (Fix list 2026-10-30 #4): its own tab after the owner's
 * first, opened by /faq?tab=install.
 */
export function FaqView({ faq, guide }: { faq: Faq; guide?: ReactNode }) {
  const tabs = useMemo(() => {
    const own = faq.tabs.map((t) => ({ id: t.id, title: t.title }));
    if (!guide) return own;
    return [
      ...own.slice(0, 1),
      { id: "install", title: "Install the app" },
      ...own.slice(1),
    ];
  }, [faq, guide]);
  const [tab, setTab] = useState(tabs[0]?.id);
  // /faq?tab=install opens that tab; the page is cached for everyone, so the browser reads it.
  const urlTab = useUrlParam("tab");
  const [seen, setSeen] = useState<string>();
  if (urlTab !== seen) {
    setSeen(urlTab);
    const hit = tabs.find((t) => t.id === urlTab);
    if (hit) setTab(hit.id);
  }
  const [q, setQ] = useState("");
  // Typing stays instant: the answers below catch up a moment later.
  const needle = useDeferredValue(q).trim().toLowerCase();
  const hits = useMemo(
    () =>
      needle
        ? faq.tabs.flatMap((t) =>
            t.sections.flatMap((sec) =>
              sec.items
                .filter((it) =>
                  `${it.q} ${it.a}`.toLowerCase().includes(needle),
                )
                .map((it) => ({ it, where: `${t.title} · ${sec.title}` })),
            ),
          )
        : [],
    [faq, needle],
  );
  const current = faq.tabs.find((t) => t.id === tab) ?? faq.tabs[0];
  const sections = faq.tabs.reduce((n, t) => n + t.sections.length, 0);
  const total = faq.tabs.reduce(
    (n, t) => n + t.sections.reduce((m, x) => m + x.items.length, 0),
    0,
  );
  const showGuide = Boolean(guide) && tab === "install";

  if (!tabs.length)
    return <p className={s.empty}>No questions have been added yet.</p>;
  return (
    <div className={s.wrap}>
      <div className={s.stats} aria-label="FAQ at a glance">
        <span>
          <b>{total}</b> answers
        </span>
        <span>
          <b>{tabs.length}</b> topics
        </span>
        <span>
          <b>{sections}</b> sections
        </span>
      </div>
      {faq.intro && (
        <div className={s.intro}>
          <Answer a={faq.intro} />
        </div>
      )}
      <label className={s.search}>
        <Search aria-hidden />
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search every question"
          aria-label="Search every question"
        />
      </label>
      {needle ? (
        <section className={s.section} aria-live="polite">
          <h2>
            {hits.length} {hits.length === 1 ? "answer" : "answers"} for “
            {q.trim()}”
          </h2>
          {guide && INSTALL_WORDS.test(needle) && (
            <button
              type="button"
              className={s.item}
              onClick={() => {
                setQ("");
                setTab("install");
              }}
            >
              <span className={s.guideHit}>
                <Smartphone aria-hidden /> Step-by-step install guides for
                iPhone, Android and the Android app file
              </span>
            </button>
          )}
          {hits.map(({ it, where }) => (
            <div key={it.id}>
              <small className={s.where}>{where}</small>
              <Item it={it} />
            </div>
          ))}
          {!hits.length && !(guide && INSTALL_WORDS.test(needle)) && (
            <p className={s.empty}>
              Nothing matches. Try another word, or{" "}
              <Link href="/contact">ask us</Link>.
            </p>
          )}
        </section>
      ) : (
        <>
          <div className={s.tabs} role="tablist" aria-label="FAQ topics">
            {tabs.map((t) => {
              const Icon = iconFor(t.title);
              return (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={t.id === (showGuide ? "install" : current?.id)}
                  onClick={() => setTab(t.id)}
                >
                  <Icon aria-hidden />
                  {t.title}
                </button>
              );
            })}
          </div>
          <div role="tabpanel" className={s.panel} key={tab}>
            {showGuide && guide}
            {!showGuide &&
              current?.sections.map((sec) => (
                <section key={sec.id} className={s.section}>
                  <h2>{sec.title}</h2>
                  {current.id === "sswx-products" ? (
                    <div className={s.products}>
                      {sec.items.map((it, i) => (
                        <Product key={it.id} it={it} n={i} />
                      ))}
                    </div>
                  ) : (
                    sec.items.map((it, i) => (
                      <Item key={it.id} it={it} n={i + 1} />
                    ))
                  )}
                </section>
              ))}
          </div>
        </>
      )}
      <p className={s.more}>
        Still stuck? <Link href="/contact">Contact us</Link> and we&apos;ll
        reply by email.
      </p>
    </div>
  );
}
