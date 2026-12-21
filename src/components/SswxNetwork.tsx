import { NETWORK } from "@/lib/seo/site";

/** A quiet footer row linking the other SSWX sites (Academy, Studio, Sports). */
export function SswxNetwork() {
  return (
    <nav
      aria-label="The SSWX network"
      className="mx-auto flex flex-wrap items-center justify-center gap-x-4 gap-y-1 pb-2 text-xs text-muted"
    >
      <span className="font-bold tracking-widest uppercase">SSWX Products</span>
      {NETWORK.map((n) => (
        <a
          key={n.name}
          href={n.url}
          title={n.what}
          className="inline-flex min-h-11 items-center hover:text-accent"
        >
          {n.name}
        </a>
      ))}
    </nav>
  );
}
