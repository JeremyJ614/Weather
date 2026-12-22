/** A page's numbers as they were when the page was made, and where the newest ones are (see lib/pages/live). */
export type LiveCopy<T> = {
  /** The feed with the newest numbers, held at the edge for `ttl` seconds. */
  url: string;
  ttl: number;
  /** When these were read (ms), 0 when they couldn't be. */
  at: number;
  data: T | null;
};
