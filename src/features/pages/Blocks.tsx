import Link from "next/link";
import type { ReactNode } from "react";
import { NavIcon } from "@/components/NavIcon";
import { RichBody } from "@/lib/news/RichBody";
import { fromMarkdown } from "@/lib/news/doc";
import {
  filled,
  links,
  type Block,
  type Go,
  type Pic,
} from "@/lib/pages/blocks";
import { Gallery, Video } from "./Live";
import s from "./Blocks.module.css";

const t = (b: Block, k: string) => (b[k] as string) ?? "";
const rows = (b: Block) =>
  ((b.items as Record<string, string>[]) ?? []).filter((r) =>
    Object.values(r).some((v) => v?.trim()),
  );

export function GoTo({
  href,
  className,
  children,
}: {
  href: string;
  className?: string;
  children: ReactNode;
}) {
  return href.startsWith("/") ? (
    <Link href={href} prefetch={false} className={className}>
      {children}
    </Link>
  ) : (
    <a
      href={href}
      className={className}
      target="_blank"
      rel="noopener noreferrer"
    >
      {children}
    </a>
  );
}

const Buttons = ({ of }: { of: Go[] }) =>
  of.length > 0 && (
    <p className={s.buttons}>
      {of.map((l, i) => (
        <GoTo key={i} href={l.href} className={s.button}>
          {l.label}
        </GoTo>
      ))}
    </p>
  );

const Photo = ({ pic, eager }: { pic: Pic; eager?: boolean }) => (
  // eslint-disable-next-line @next/next/no-img-element -- resized WebP from our bucket
  <img
    src={pic.src}
    alt={pic.alt}
    loading={eager ? "eager" : "lazy"}
    fetchPriority={eager ? "high" : undefined}
    decoding="async"
  />
);
const Title = ({ b }: { b: Block }) =>
  t(b, "title") && <h2>{t(b, "title")}</h2>;
/** Text with its marks, drawn the way a news post is. */
const Rich = ({ md }: { md: string }) => <RichBody doc={fromMarkdown(md)} />;

/** One block of a page the owner built. The page and the editor both draw it with this. */
export function BlockView({ b, first }: { b: Block; first?: boolean }) {
  const look = t(b, "look");
  switch (b.t) {
    case "hero": {
      const pic = b.pic as Pic | null;
      const H = first ? "h1" : "h2";
      return (
        <header
          className={s.hero}
          data-look={look === "photo" && !pic ? "glow" : look}
        >
          <div className={s.behind} aria-hidden={look !== "photo" || undefined}>
            {look === "photo" && pic && <Photo pic={pic} eager={first} />}
            {look === "storm" && (
              <>
                <i />
                <i />
                <svg viewBox="0 0 120 200" aria-hidden>
                  <path d="M70 0 52 62l22 4-34 58 20 5-26 71 58-88-23-5 31-48-24-6L96 0Z" />
                </svg>
              </>
            )}
          </div>
          <div>
            {t(b, "kicker") && <p className={s.kicker}>{t(b, "kicker")}</p>}
            {t(b, "title") && <H>{t(b, "title")}</H>}
            {t(b, "text") && <p className={s.lead}>{t(b, "text")}</p>}
            <Buttons of={links(b.links)} />
          </div>
        </header>
      );
    }
    case "text":
      return (
        <section className={s.text} data-look={look}>
          <Rich md={t(b, "md")} />
        </section>
      );
    case "cards":
      return (
        <section>
          <Title b={b} />
          <ul className={s.cards}>
            {rows(b).map((r, i) => {
              const inside = (
                <>
                  {r.icon && <NavIcon name={r.icon} className={s.icon} />}
                  {r.title && <h3>{r.title}</h3>}
                  {r.text && <p>{r.text}</p>}
                </>
              );
              return (
                <li key={i}>
                  {r.href ? (
                    <GoTo href={r.href}>{inside}</GoTo>
                  ) : (
                    <div>{inside}</div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      );
    case "pic":
      return (
        <figure className={s.pic} data-look={look}>
          {b.pic ? <Photo pic={b.pic as Pic} /> : null}
          {t(b, "cap") && <figcaption>{t(b, "cap")}</figcaption>}
        </figure>
      );
    case "gallery":
      return (
        <section>
          <Title b={b} />
          <Gallery pics={b.pics as Pic[]} strip={look === "strip"} />
        </section>
      );
    case "steps":
      return (
        <section>
          <Title b={b} />
          <ol className={s.steps}>
            {rows(b).map((r, i) => (
              <li key={i}>
                <b data-word={r.mark ? "" : undefined}>{r.mark || i + 1}</b>
                <div>
                  {r.title && <h3>{r.title}</h3>}
                  {r.text && <p>{r.text}</p>}
                </div>
              </li>
            ))}
          </ol>
        </section>
      );
    case "numbers":
      return (
        <section>
          <Title b={b} />
          <dl className={s.numbers}>
            {rows(b).map((r, i) => (
              <div key={i}>
                <dt>{r.label}</dt>
                <dd>{r.value}</dd>
              </div>
            ))}
          </dl>
        </section>
      );
    case "faq":
      return (
        <section>
          <Title b={b} />
          <div className={s.faq}>
            {rows(b).map((r, i) => (
              <details key={i}>
                <summary>{r.q}</summary>
                <Rich md={r.a ?? ""} />
              </details>
            ))}
          </div>
        </section>
      );
    case "quote":
      return (
        <figure className={s.quote}>
          <blockquote>{t(b, "text")}</blockquote>
          {t(b, "who") && <figcaption>{t(b, "who")}</figcaption>}
        </figure>
      );
    case "callout":
      return (
        <aside className={s.callout} data-tone={t(b, "tone")}>
          <Rich md={t(b, "text")} />
        </aside>
      );
    case "buttons":
      return (
        <div className={s.row}>
          <Buttons of={links(b.links)} />
        </div>
      );
    case "video":
      return <Video id={t(b, "video")} cap={t(b, "cap")} />;
    case "line":
      return (
        <div className={s.line} data-look={look} role="separator">
          {look === "bolt" && (
            <svg viewBox="0 0 24 24" aria-hidden>
              <path d="M13.5 2 5 13.6h5.6L9.4 22 19 9.7h-6.2Z" />
            </svg>
          )}
        </div>
      );
  }
}

/** A whole page as visitors see it: every block that has something in it. */
export function PageBlocks({ blocks }: { blocks: Block[] }) {
  const shown = blocks.filter(filled);
  return (
    <div className={s.page}>
      {shown.map((b, i) => (
        <div key={b.id} className={s.block} data-t={b.t}>
          <BlockView b={b} first={i === 0} />
        </div>
      ))}
    </div>
  );
}
