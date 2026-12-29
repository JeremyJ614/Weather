import { roomFor, simplify } from "@/features/replay/chaselog/codec";
import { driveSeconds } from "@/features/replay/import/drives";
import type { TornadoInput } from "@/features/replay/core/chase";
import { chaseFacts, type ChaseFacts, type Fix } from "./stats";
import { encodeSketch } from "./sketch";

/** Everything the log, the season stats and the season map need from a chase, so none of them loads the route. */
export type ChaseSummary = {
  duration_min: number;
  bbox: [number, number, number, number];
  sketch: string;
  facts: ChaseFacts;
};

const r5 = (n: number) => Math.round(n * 1e5) / 1e5;

/**
 * The summary saved with a chase (and recomputed when one is edited): drive time, bounding box, a
 * 48 point sketch of the route and the measured facts. `fixes` are the track as imported
 * ([epoch seconds, lat, lon]); `torn` are the kept tornadoes, in seconds from the first fix.
 */
export function summarize(fixes: Fix[], torn: TornadoInput[]): ChaseSummary {
  const T0 = fixes[0][0];
  const kept = simplify(fixes, roomFor(fixes));
  // The same rounding the stored track gets, so facts match a later re-measure of the payload.
  const track: Fix[] = kept.map(([t, la, lo]) => [
    Math.round(t - T0),
    r5(la),
    r5(lo),
  ]);
  let s = 90;
  let n = -90;
  let w = 180;
  let e = -180;
  for (const [, la, lo] of fixes) {
    s = Math.min(s, la);
    n = Math.max(n, la);
    w = Math.min(w, lo);
    e = Math.max(e, lo);
  }
  return {
    // Time on the road: the nights of a chase over several days aren't driving.
    duration_min: Math.max(0, Math.round(driveSeconds(track) / 60)),
    bbox: [r5(w), r5(s), r5(e), r5(n)],
    sketch: encodeSketch(simplify(fixes, 48).map(([, la, lo]) => [la, lo])),
    facts: chaseFacts(track, torn),
  };
}
