import Link from "@/components/IntentLink";
import { ChevronRight } from "lucide-react";
import { JsonLd } from "./JsonLd";
import { SITE } from "@/lib/seo/site";

export type Crumb = { name: string; href?: string };

/**
 * The trail to a page (Home › Library › Article), drawn above the page and sent to search as
 * BreadcrumbList markup. The last crumb is the page itself and has no link.
 */
/** `inset`: on a page whose sections keep their own side margins, so the trail needs one too. */
export function Breadcrumbs({
  trail,
  inset,
}: {
  trail: Crumb[];
  inset?: boolean;
}) {
  const all: Crumb[] = [{ name: "Home", href: "/" }, ...trail];
  return (
    <nav aria-label="Breadcrumb" className={inset ? "mb-3 px-4 pt-2" : "mb-3"}>
      <ol className="flex flex-wrap items-center gap-x-1 gap-y-0.5 text-xs text-muted">
        {all.map((c, i) => {
          const last = i === all.length - 1;
          return (
            <li key={c.name} className="flex items-center gap-1">
              {last || !c.href ? (
                <span
                  aria-current={last ? "page" : undefined}
                  className={last ? "text-text" : undefined}
                >
                  {c.name}
                </span>
              ) : (
                <Link
                  href={c.href}
                  className="inline-flex min-h-6 items-center hover:text-accent"
                >
                  {c.name}
                </Link>
              )}
              {!last && (
                <ChevronRight className="size-3 opacity-60" aria-hidden />
              )}
            </li>
          );
        })}
      </ol>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@type": "BreadcrumbList",
          itemListElement: all.map((c, i) => ({
            "@type": "ListItem",
            position: i + 1,
            name: c.name,
            ...(c.href && i < all.length - 1
              ? { item: new URL(c.href, SITE.url).toString() }
              : {}),
          })),
        }}
      />
    </nav>
  );
}
