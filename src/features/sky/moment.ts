/**
 * The moment the page's sky shows. The Storm Dial turns it; null is the present. Kept apart from
 * the sky itself, so either can be on a page without the other.
 */
type Told = (at: number | null, quick: boolean) => void;
const told = new Set<Told>();
let moment: number | null = null;

export const skyMoment = {
  get: () => moment,
  set(at: number | null, quick = false) {
    if (at === moment && quick) return;
    moment = at;
    for (const f of told) f(at, quick);
  },
  on(f: Told) {
    told.add(f);
    return () => void told.delete(f);
  },
};
