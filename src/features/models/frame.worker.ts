/// <reference lib="webworker" />
import {
  drawDiffs,
  drawJob,
  drawSeries,
  type DiffJob,
  type FrameJob,
  type SeriesJob,
} from "./draw";

/**
 * Draws HRRR and GFS frames on the viewer's own device (owner, 2026-11-02, after Vercel paused
 * the project for going over its free usage): the GRIB record comes straight from NOAA's open
 * data on AWS (which allows it) and is drawn with exactly the code the server used.
 */
export type { DiffJob, FrameJob, SeriesJob };
export type FrameOut =
  | {
      id: number;
      png: Blob;
      cities: (number | null)[] | null;
      values: (number | null)[] | null;
    }
  | {
      id: number;
      steps: { png: Blob; values: (number | null)[] | null }[];
    }
  | {
      id: number;
      diffs: {
        cold: Blob;
        warm: Blob;
        change: (number | null)[] | null;
        now: (number | null)[] | null;
      }[];
    }
  | { id: number; error: string };

self.onmessage = async (e: MessageEvent<FrameJob | SeriesJob | DiffJob>) => {
  const { id, ...job } = e.data;
  try {
    if ("bases" in job)
      self.postMessage({ id, diffs: await drawDiffs(job) } satisfies FrameOut);
    else if ("steps" in job)
      self.postMessage({ id, steps: await drawSeries(job) } satisfies FrameOut);
    else self.postMessage({ id, ...(await drawJob(job)) } satisfies FrameOut);
  } catch (err) {
    self.postMessage({ id, error: String(err) } satisfies FrameOut);
  }
};
