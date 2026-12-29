import { strongestOf, type TornadoInput } from "@/features/replay/core/chase";
import { packChase } from "@/features/replay/chaselog/codec";
import type { TrackSummary } from "@/features/replay/import/build";
import type { ParsedTrack } from "@/features/replay/import/types";
import { summarize } from "./summary";

/** What the log reads of a chase; the route itself is only read when one is opened. */
export const CHASE_COLUMNS =
  "id,title,day,day_from,day_to,miles,tornadoes,strongest,duration_min,bbox,sketch,facts";

/**
 * A chase's row as it is saved, new or changed. The summary goes with it, so the log, the season
 * stats and the season map never load the route. `torn` are timed from the first fix.
 */
export const chaseFields = (
  title: string,
  sum: TrackSummary,
  track: ParsedTrack,
  torn: TornadoInput[],
) => ({
  title,
  day: sum.day,
  day_from: sum.firstDay,
  day_to: sum.lastDay,
  tz: sum.tz,
  miles: Math.round(sum.miles * 10) / 10,
  tornadoes: torn.length,
  strongest: torn.length ? strongestOf(torn) : null,
  payload: packChase(
    title,
    sum.tz,
    track.fixes,
    torn,
    track.intercept,
    track.drawn,
  ),
  ...summarize(track.fixes, torn),
});
