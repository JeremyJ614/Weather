import { pick, type Colors } from "@/lib/colors/pick";
import { EF_COLORS } from "@/lib/colors/ef";
import type { LineIn } from "@/features/maps/geoWork";
import type { Track } from "./data";

export const EF_ORDER = ["EFU", "EF0", "EF1", "EF2", "EF3", "EF4", "EF5"];
export const efColor = (colors: Colors, ef: string) =>
  pick(colors, `ef:${ef}`, EF_COLORS[ef]);

/** Tracks as map lines, weakest first so the strongest paths draw on top. */
export const trackLines = (
  tracks: Pick<Track, "d" | "ef">[],
  colors: Colors,
): LineIn[] =>
  EF_ORDER.flatMap((ef, k) =>
    tracks
      .filter((t) => t.ef === ef)
      .map((t) => ({ d: t.d, c: efColor(colors, ef), w: 1.6 + k * 0.35 })),
  );
