/// <reference lib="webworker" />
import {
  askField,
  drawDiffs,
  drawJob,
  drawMaxima,
  drawRadar,
  drawSeries,
  rawRadar,
  type AskJob,
  type DiffJob,
  type FrameJob,
  type MaxJob,
  type RadarJob,
  type RawJob,
  type SeriesJob,
} from "./draw";

/**
 * Draws HRRR and GFS frames on the viewer's own device (owner, 2026-11-02, after Vercel paused
 * the project for going over its free usage): the GRIB record comes straight from NOAA's open
 * data on AWS (which allows it) and is drawn with exactly the code the server used.
 */
export type { AskJob, DiffJob, FrameJob, MaxJob, RadarJob, RawJob, SeriesJob };
export type FrameOut =
  | {
      id: number;
      png: Blob;
      cities: (number | null)[] | null;
      values: (number | null)[] | null;
    }
  | {
      id: number;
      png: Blob;
      top: number | null;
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
  | {
      id: number;
      maxima: {
        png: Blob;
        high: (number | null)[] | null;
        low: (number | null)[] | null;
      }[];
    }
  | ({ id: number } & Awaited<ReturnType<typeof rawRadar>>)
  | { id: number; read: (number | null)[] }
  | { id: number; error: string };

type Job = AskJob | FrameJob | SeriesJob | DiffJob | MaxJob | RadarJob | RawJob;
type Port = Pick<MessagePort, "postMessage"> & {
  onmessage: ((e: MessageEvent<Job>) => void) | null;
};

function answer(port: Port) {
  const say = (o: FrameOut) => port.postMessage(o);
  port.onmessage = async (e) => {
    const { id, ...job } = e.data;
    try {
      if ("ask" in job) say({ id, ...(await askField(job)) });
      else if ("raw" in job) say({ id, ...(await rawRadar(job)) });
      else if ("mrms" in job) say({ id, ...(await drawRadar(job)) });
      else if ("days" in job) say({ id, maxima: await drawMaxima(job) });
      else if ("bases" in job) say({ id, diffs: await drawDiffs(job) });
      else if ("steps" in job) say({ id, steps: await drawSeries(job) });
      else say({ id, ...(await drawJob(job)) });
    } catch (err) {
      say({ id, error: String(err) });
    }
  };
}

// On a computer the browser's tabs share this worker (upgrade 5.1): one reader, one pool, and a
// map open in two tabs is downloaded once. On a phone each page has its own.
if ("onconnect" in self)
  (self as { onconnect: unknown }).onconnect = (e: MessageEvent) =>
    answer(e.ports[0] as Port);
else answer(self as unknown as Port);
