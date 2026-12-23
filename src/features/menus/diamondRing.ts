/**
 * The geometry of the owner's floating action menu (his .zip, 2026-12-22): a square button turned
 * 45°, and five more of the same size that slide out from under it to the squares around it,
 * bottom to top along the inner side. Distances are from the button's middle, in px.
 */
export const S = 62;
/** Middle to corner. */
export const D = (S * Math.SQRT2) / 2;
/** Middle of the button to the middle of the square straight above, below or beside it. */
export const R = S * Math.SQRT2;
/** Squares on show at once, as in the original. */
export const SHOWN = 5;

/** The seven squares a page can pass through; the first and last are off the ring, out of sight. */
const STOPS: [number, number][] = [
  [R / 2, R / 2],
  [0, R],
  [-R / 2, R / 2],
  [-R, 0],
  [-R / 2, -R / 2],
  [0, -R],
  [R / 2, -R / 2],
];

/** Where a page sits at place `p`: 0 is below the button, 2 beside it, 4 above it. */
export function placeAt(p: number, left = false): [number, number] {
  const t = Math.min(5, Math.max(-1, p)) + 1;
  const i = Math.min(5, Math.floor(t));
  const f = t - i;
  const [a, b] = [STOPS[i], STOPS[i + 1]];
  const x = a[0] + (b[0] - a[0]) * f;
  return [left ? -x : x, a[1] + (b[1] - a[1]) * f];
}

/** Off the ring a page is gone; it fades on its way around the button's outer side. */
export const shownAt = (p: number) =>
  Math.max(0, Math.min(1, p < 0 ? 1 + p : 5 - p));

/** Its name goes sooner, before it can cross the names of the pages next to it. */
export const namedAt = (p: number) =>
  Math.max(0, Math.min(1, p < 0 ? 1 + 3 * p : 1 - 3 * (p - 4)));

/**
 * The place of page `i` of `n` once the ring has turned by `turn` pages. Up to five pages stand
 * still, gathered around the middle; more go around the button and come back.
 */
export function placeOf(i: number, n: number, turn: number) {
  if (n <= SHOWN) return i + Math.ceil((SHOWN - n) / 2);
  return ((((i - turn + 1) % n) + n) % n) - 1;
}

/** The turn nearest to `from` that brings page `i` onto the ring, or `from` if it is there. */
export function turnTo(i: number, n: number, from: number) {
  const at = Math.round(from);
  const p = placeOf(i, n, at);
  if (n <= SHOWN || (p >= 0 && p <= SHOWN - 1)) return at;
  // Forward by p − 4 brings it in at the top; back by n − p brings it in at the bottom.
  const on = p < 0 ? 0 : p - (SHOWN - 1);
  const back = p < 0 ? 1 : n - p;
  return on && on <= back ? at + on : at - back;
}
