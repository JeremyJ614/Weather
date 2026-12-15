/**
 * Snow that settles. A strip of columns holds the drift height; each landed flake adds a little
 * to its column and the heap relaxes sideways so it forms soft banks instead of spikes.
 * Pure so the behaviour can be tested; the component only draws it.
 */
export const MAX_DRIFT = 15;

export type Drift = Float32Array;

export const newDrift = (cols: number): Drift => new Float32Array(cols);

/** Adds one flake's worth of snow at a column and lets it slump into neighbours. */
export function land(d: Drift, col: number, amount = 2.4): void {
  const c = Math.max(0, Math.min(d.length - 1, col));
  // A flake is wider than a column: it settles across five, heaviest in the middle.
  const spread = [0.08, 0.22, 0.4, 0.22, 0.08];
  for (let k = -2; k <= 2; k++) {
    const i = c + k;
    if (i < 0 || i >= d.length) continue;
    d[i] = Math.min(MAX_DRIFT, d[i] + amount * spread[k + 2]);
  }
  relax(d, c);
}

/** Moves snow downhill from a column when it is steeper than the angle of repose. */
export function relax(d: Drift, from: number, repose = 1.7): void {
  for (let pass = 0; pass < 3; pass++) {
    for (
      let i = Math.max(0, from - 3);
      i <= Math.min(d.length - 1, from + 3);
      i++
    ) {
      for (const j of [i - 1, i + 1]) {
        if (j < 0 || j >= d.length) continue;
        const diff = d[i] - d[j];
        if (diff > repose) {
          const m = (diff - repose) / 2;
          d[i] -= m;
          d[j] += m;
        }
      }
    }
  }
}

/** Flakes a second for a forecast snow total in inches: a trace is a drizzle, a foot is a storm. */
export const flakeRate = (inches: number) =>
  Math.round(6 + Math.min(1, Math.max(0, inches) / 12) * 54);

/** Total snow on the strip, for tests and for knowing when a shake has anything to clear. */
export const depth = (d: Drift) =>
  d.reduce((a, b) => a + b, 0) / Math.max(1, d.length);

export function clear(d: Drift): void {
  d.fill(0);
}
