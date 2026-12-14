import type { Pass } from "./passes";

/**
 * The words and score for a pass, kept apart from the orbit math so a page can show them without
 * loading satellite.js up front.
 */
/** Plain words for how bright: "Very bright" down to "Faint". */
export function brightWord(mag: number | null) {
  if (mag == null) return null;
  return mag <= -2.5
    ? "Brilliant"
    : mag <= -1
      ? "Very bright"
      : mag <= 1
        ? "Bright"
        : mag <= 3
          ? "Easy to see"
          : "Faint";
}

/** A score for a visible pass from 0 to 100: height, brightness, length and clouds. */
export function passScore(p: Pass, cloud: number | null) {
  if (!p.seen) return 0;
  const high = Math.min(1, p.peak.el / 70);
  const long = Math.min(1, (p.seen.to - p.seen.from) / 300_000);
  const bright =
    p.mag == null ? 0.55 : Math.min(1, Math.max(0, (3 - p.mag) / 5));
  const sky = cloud == null ? 0.8 : 1 - Math.min(1, cloud / 100);
  return Math.round(
    (0.35 * high + 0.25 * long + 0.4 * bright) * (0.25 + 0.75 * sky) * 100,
  );
}
