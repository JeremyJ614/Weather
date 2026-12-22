const KEY = "sswx-often";
/** Pages kept, and the count at which they are all halved, so an old habit fades. */
const KEEP = 24;
const CAP = 40;

type Counts = Record<string, number>;
const read = (): Counts => {
  try {
    const c = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    return c && typeof c === "object" ? (c as Counts) : {};
  } catch {
    return {};
  }
};

/** Counts one opening of a page, on this phone only. */
export function countOpen(slug: string) {
  if (!/^[a-z0-9-]{1,48}$/.test(slug)) return;
  const c = read();
  c[slug] = (c[slug] ?? 0) + 1;
  const top = Object.entries(c)
    .sort((a, b) => b[1] - a[1])
    .slice(0, KEEP)
    .map(([k, n]) => [k, c[slug] > CAP ? Math.ceil(n / 2) : n]);
  try {
    localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(top)));
  } catch {
    /* Private mode or full: the menu's own order is used. */
  }
}

/**
 * The pages worth loading ahead: the ones this person opens most, then the menu's first. Each one
 * is asked for in several pieces, and every piece of a members' page checks the session, so it is
 * the three likeliest rather than the menu's first ten (free limits, 2026-12-22).
 */
export function likely(menu: string[], here: string, n = 3): string[] {
  const c = read();
  const habit = Object.keys(c)
    .filter((k) => c[k] >= 3 && menu.includes(k))
    .sort((a, b) => c[b] - c[a]);
  return [...new Set([...habit, ...menu])]
    .filter((k) => k !== here)
    .slice(0, n);
}
