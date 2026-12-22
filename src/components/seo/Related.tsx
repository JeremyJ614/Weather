import Link from "@/components/IntentLink";
import { ArrowUpRight, BookA, Library, Newspaper } from "lucide-react";
import type { RelatedItem } from "@/lib/seo/related";

const ICON = { Library, Glossary: BookA, News: Newspaper } as const;

/** Up to five pages that go with this one: plain links in a calm card grid, so readers keep reading. */
export function Related({
  items,
  heading = "Keep reading",
}: {
  items: RelatedItem[];
  heading?: string;
}) {
  if (!items.length) return null;
  return (
    <aside aria-labelledby="related-h" className="mt-8 grid gap-3">
      <h2 id="related-h" className="display text-base text-accent">
        {heading}
      </h2>
      <ul className="grid gap-2 sm:grid-cols-2">
        {items.map((it) => {
          const Icon = ICON[it.kind];
          return (
            <li key={it.href}>
              <Link
                href={it.href}
                className="group grid h-full min-h-11 gap-1 rounded-2xl border border-line bg-surface/70 p-3 transition-[transform,border-color] duration-200 hover:border-[var(--lit-line)] active:scale-[0.99] motion-reduce:transition-none"
              >
                <span className="flex items-center gap-1.5 text-[11px] font-bold tracking-wide text-accent uppercase">
                  <Icon className="size-3.5" aria-hidden />
                  {it.kind}
                  <ArrowUpRight
                    className="ml-auto size-3.5 opacity-0 transition-opacity group-hover:opacity-100"
                    aria-hidden
                  />
                </span>
                <b className="text-sm leading-snug text-text">{it.title}</b>
                <span className="line-clamp-2 text-xs text-muted">
                  {it.blurb}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </aside>
  );
}
