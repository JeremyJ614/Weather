/// <reference lib="webworker" />
import { decodeTrack } from "@/features/replay/chaselog/codec";
import type { StoredChase } from "@/features/replay/chaselog/codec";
import { summarize, type ChaseSummary } from "./summary";

/**
 * Measures saved chases off the main thread (W4B-20): decodes the stored track and works out the
 * summary (drive time, box, sketch, facts), so a big season never freezes the page.
 */
export type StatsIn = { id: string; payload: StoredChase };
export type StatsOut = { id: string; summary: ChaseSummary | null };

self.onmessage = (e: MessageEvent<StatsIn>) => {
  const { id, payload } = e.data;
  let summary: ChaseSummary | null = null;
  try {
    const track = decodeTrack(payload.track);
    if (track.length >= 2) summary = summarize(track, payload.torn ?? []);
  } catch {
    // A chase that cannot be read keeps its log numbers only.
  }
  (self as unknown as Worker).postMessage({ id, summary } satisfies StatsOut);
};
