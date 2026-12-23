/**
 * Changes of radar and camera the owner recorded while a chase film played (W15). They travel in
 * the page's address like every other option, so a file made on the server has them too: a letter
 * and the thousandth of the film it happens at ("v120B300": velocity at 12%, behind the car at 30%).
 */
export type Cue = { p: number; key: string };
export const CUE = {
  radar: { a: "auto", r: "ref", v: "vel", h: "half", m: "beat", x: "off" },
  view: {
    D: "director",
    B: "behind",
    T: "top",
    S: "storm",
    O: "orbit",
    W: "whole",
  },
} as const;
export type RadarMode = (typeof CUE.radar)[keyof typeof CUE.radar];
export type ViewId = (typeof CUE.view)[keyof typeof CUE.view];

/** One option holds 40 characters (ten changes), so they are spread over three. */
export const CUE_KEYS = ["cues", "cuesb", "cuesc"] as const;
const EACH = 10;
export const MOST_CUES = CUE_KEYS.length * EACH;

const order = (c: Cue[]) => c.slice().sort((a, b) => a.p - b.p);

export function parseCues(s: string): Cue[] {
  return order(
    [...String(s ?? "").matchAll(/([avrhmxDBTSOW])(\d{3})/g)].map((m) => ({
      key: m[1],
      p: +m[2] / 1000,
    })),
  );
}

export const cuesOf = (o: Record<string, unknown>) =>
  parseCues(CUE_KEYS.map((k) => String(o[k] ?? "")).join(""));

/** The options that hold a list of changes (empty ones too, so old ones are cleared). */
export function cueOpts(c: Cue[]): Record<string, string> {
  const text = order(c)
    .slice(0, MOST_CUES)
    .map(
      (x) =>
        x.key +
        String(Math.min(999, Math.max(0, Math.round(x.p * 1000)))).padStart(
          3,
          "0",
        ),
    );
  return Object.fromEntries(
    CUE_KEYS.map((k, i) => [k, text.slice(i * EACH, (i + 1) * EACH).join("")]),
  );
}

/** What was picked at a point of the film and the one before it, with how long ago it changed. */
export function cueAt<T extends string>(
  cues: Cue[],
  map: Record<string, T>,
  start: T,
  p: number,
): { now: T; was: T; since: number } {
  let now = start;
  let was = start;
  let since = Infinity;
  for (const c of cues) {
    const v = map[c.key];
    if (!v || c.p > p) continue;
    was = now;
    now = v;
    since = p - c.p;
  }
  return { now, was, since };
}
