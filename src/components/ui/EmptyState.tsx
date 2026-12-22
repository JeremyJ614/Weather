import Link from "@/components/IntentLink";
import type { ReactNode } from "react";
import { CloudSun } from "lucide-react";
import type { Next } from "@/lib/ui/nextWatch";

/**
 * A calm "nothing happening" card that points to the next thing worth watching (W5-33).
 * Not an error: the icon is quiet, the words are plain, and there is always somewhere to go.
 */
export function EmptyState({
  next,
  icon,
  className = "",
}: {
  next: Next;
  icon?: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`grid justify-items-center gap-2 rounded-2xl border border-line p-5 text-center ${className}`}
      style={{
        background: "color-mix(in srgb, var(--surface) 88%, var(--accent) 4%)",
      }}
      aria-label={next.title}
      suppressHydrationWarning
    >
      <span
        aria-hidden
        className="grid size-11 place-items-center rounded-full border border-line text-accent"
      >
        {icon ?? <CloudSun className="size-5" />}
      </span>
      <h2 className="display text-base text-accent">{next.title}</h2>
      <p className="max-w-md text-sm leading-relaxed text-muted">{next.line}</p>
      <div className="mt-1 flex flex-wrap justify-center gap-2">
        {next.links.map((l, i) => (
          <Link
            key={l.href}
            href={l.href}
            className={`inline-flex min-h-11 items-center rounded-full border px-4 text-xs font-bold ${i === 0 ? "border-accent bg-lit text-accent" : "border-line text-text"}`}
          >
            {l.label}
          </Link>
        ))}
      </div>
    </section>
  );
}
