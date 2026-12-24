/** "Start this page's parts over": what the Try now button sends when a page has no retry of its own. */
export const AGAIN = "sswx-again";
/** Set when the person chose to see the last good copy: whose it is, and when it was made. */
export type Old = { who: string; at: number };

export const startAgain = (old?: Old) =>
  window.dispatchEvent(new CustomEvent(AGAIN, { detail: old ?? null }));
