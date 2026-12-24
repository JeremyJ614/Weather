/**
 * One watcher for the whole site (upgrade 8.2): is this on the screen, or about to be? Everything
 * that draws or moves asks here instead of making a watcher of its own.
 */
type Tell = (on: boolean) => void;
/** How early: a quarter of a screen for things that move, two screens for rows of a long list. */
const EARLY = { near: "25% 25%", far: "200% 25%" };
type Reach = keyof typeof EARLY;

class Eye {
  private tells = new Map<Element, Set<Tell>>();
  private known = new WeakMap<Element, boolean>();
  private io: IntersectionObserver;
  constructor(rootMargin: string) {
    this.io = new IntersectionObserver(
      (seen) => {
        for (const e of seen) {
          this.known.set(e.target, e.isIntersecting);
          this.tells.get(e.target)?.forEach((f) => f(e.isIntersecting));
        }
      },
      { rootMargin },
    );
  }
  watch(el: Element, tell: Tell) {
    let all = this.tells.get(el);
    if (!all) {
      this.tells.set(el, (all = new Set()));
      this.io.observe(el);
    } else if (this.known.has(el)) tell(this.known.get(el)!);
    const mine = all;
    mine.add(tell);
    return () => {
      mine.delete(tell);
      if (mine.size || this.tells.get(el) !== mine) return;
      this.tells.delete(el);
      this.known.delete(el);
      this.io.unobserve(el);
    };
  }
}
const eyes: Partial<Record<Reach, Eye>> = {};

/** Calls `tell` now or in a moment, and again each time `el` comes near or leaves the screen. */
export function onScreen(
  el: Element,
  tell: Tell,
  reach: Reach = "near",
): () => void {
  if (typeof IntersectionObserver === "undefined") {
    tell(true);
    return () => {};
  }
  return (eyes[reach] ??= new Eye(EARLY[reach])).watch(el, tell);
}
