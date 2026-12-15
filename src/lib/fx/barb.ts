/** A wind barb for a speed in knots: flags are 50, full barbs 10, half barbs 5. */
export type BarbParts = { flags: number; full: number; half: number };

export function barbParts(kt: number): BarbParts {
  let k = Math.max(0, Math.round(kt / 5) * 5);
  const flags = Math.floor(k / 50);
  k -= flags * 50;
  const full = Math.floor(k / 10);
  k -= full * 10;
  return { flags, full, half: k >= 5 ? 1 : 0 };
}

/** Beaufort style names for a speed in knots. */
export function windWord(kt: number): string {
  if (kt < 1) return "Calm";
  if (kt <= 10) return "Light";
  if (kt <= 21) return "Breezy";
  if (kt <= 33) return "Strong breeze";
  if (kt <= 47) return "Gale";
  if (kt <= 63) return "Storm force";
  return "Hurricane force";
}

export const KT_PER_MPH = 0.868976;
export const mphToKt = (mph: number) => mph * KT_PER_MPH;
export const ktToMph = (kt: number) => kt / KT_PER_MPH;
