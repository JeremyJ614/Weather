import { card, stamp, type MapKey } from "./card";

/** What an experimental map's card says about it (Engines). */
export type Brand = {
  name: string;
  sub: string;
  /** The lead line, then a short paragraph on how it works. */
  how: [string, string];
};

/**
 * A live map's picture, just as it's framed on screen: the card (the page's name, the lit map
 * and its key), or with `plain` only the map, what it shows, when, and its key (W18).
 */
export async function liveCard(
  shot: HTMLCanvasElement,
  o: {
    label: string;
    /** The time on the map; now when it isn't given. */
    when?: string;
    key?: MapKey | null;
    brand?: Brand;
  },
  plain: boolean,
): Promise<Blob> {
  const b = o.brand;
  const at = o.when ?? stamp();
  // The page's name heads the card. The Homepage's heading is a whole sentence (for search
  // engines): there the map's own name does.
  const h1 = document.querySelector("h1")?.textContent?.trim();
  const own = !h1 || h1.length > 40;
  const [head, rest] = o.label.split(": ");
  const what = own && rest ? rest[0].toUpperCase() + rest.slice(1) : o.label;
  const c = await card(
    b?.name ?? (own ? head : h1),
    b?.sub ?? (at ? `${what} · ${at}` : what),
    undefined,
    plain && [b ? b.name : o.label, at],
  );
  c.frame(shot, 1500);
  c.key(o.key);
  if (b)
    c.panel("How it works", "Experimental", () => {
      c.text(b.how[0], { size: 26, weight: 700 });
      c.gap(8);
      c.text(b.how[1], { size: 22, alpha: 0.78, max: 6 });
    });
  return c.finish(
    b
      ? "An experimental guide, never a warning. Act on National Weather Service warnings."
      : `weather.sswx.space${location.pathname === "/" ? "" : location.pathname}`,
  );
}
