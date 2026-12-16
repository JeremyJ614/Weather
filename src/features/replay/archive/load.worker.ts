/**
 * Fetches, parses and prepares one archive day off the main thread (W4B-2).
 *
 * The biggest days are a megabyte of JSON. Parsing it, working out the
 * distances along every path and simplifying every polygon for low zoom used to
 * happen on the page's own thread, and the page froze for as long as that took.
 * Here the page only receives the finished day.
 */
import type { ArchiveEvent } from "./types";
import { failureText, prepareDay } from "./prepareDay";
import type { Replayable } from "@/features/replay/map/replayable";
import { fetchPacked } from "./unpack";

export type LoadRequest = { url: string };
export type LoadReply =
  | { ok: true; replay: Replayable }
  | { ok: false; message: string }
  | { started: true };

self.onmessage = async (e: MessageEvent<LoadRequest>) => {
  // Tells the page this worker is alive, so a big day may take as long as it needs (fix list 11).
  self.postMessage({ started: true } satisfies LoadReply);
  try {
    const got = e.data.url.endsWith(".bin")
      ? await fetchPacked(e.data.url)
      : await fetch(e.data.url);
    if (got instanceof Response && !got.ok) {
      self.postMessage({
        ok: false,
        message: failureText(got.status),
      } satisfies LoadReply);
      return;
    }
    const event = (
      got instanceof Response ? await got.json() : got
    ) as ArchiveEvent;
    self.postMessage({
      ok: true,
      replay: prepareDay(event),
    } satisfies LoadReply);
  } catch (err) {
    self.postMessage({
      ok: false,
      message: err instanceof Error ? err.message : String(err),
    } satisfies LoadReply);
  }
};
