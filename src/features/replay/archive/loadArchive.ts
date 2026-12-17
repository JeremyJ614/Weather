import type { ArchiveEvent } from "./types";
import { failureText, prepareDay } from "./prepareDay";
import type { Replayable } from "@/features/replay/map/replayable";
import { fetchPacked } from "./unpack";

const LIMIT_MS = 30_000;

/**
 * One archive day, ready to replay.
 *
 * Read and prepared on the page's own thread. A load worker used to do this (W4B-2), but on
 * some phones and in the app the worker started and then never answered, so the replay sat on
 * an empty map and picking another day hung the same way (owner, 2026-12-17). The packed
 * files make the work small: the biggest day (27 April 2011) parses and prepares in about
 * 50 ms on a desktop. A frame is given first so "Loading the day" paints, and a day that takes
 * longer than 30 seconds to arrive fails with a message and a retry instead of loading forever.
 */
export async function loadArchive(
  url: string,
  signal: AbortSignal,
): Promise<Replayable> {
  const ctl = new AbortController();
  const stop = () => ctl.abort();
  signal.addEventListener("abort", stop);
  const timer = window.setTimeout(stop, LIMIT_MS);
  try {
    const got = url.endsWith(".bin")
      ? await fetchPacked(url, ctl.signal)
      : await fetch(url, { signal: ctl.signal });
    let event: ArchiveEvent;
    if (got instanceof Response) {
      if (!got.ok) throw new Error(failureText(got.status));
      event = (await got.json()) as ArchiveEvent;
    } else event = got as ArchiveEvent;
    await new Promise((r) => requestAnimationFrame(r));
    if (signal.aborted) throw new DOMException("Aborted", "AbortError");
    return prepareDay(event);
  } catch (e) {
    if (signal.aborted) throw new DOMException("Aborted", "AbortError");
    if (ctl.signal.aborted)
      throw new Error("The day took too long to load. Try again.");
    throw e;
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", stop);
  }
}
