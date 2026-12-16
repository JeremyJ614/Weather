import type { ArchiveEvent } from "./types";
import { failureText, prepareDay } from "./prepareDay";
import type { LoadReply, LoadRequest } from "./load.worker";
import type { Replayable } from "@/features/replay/map/replayable";
import { fetchPacked } from "./unpack";

/** The page's own thread does the work: the fallback, and what runs where there are no workers. */
async function onThisThread(
  url: string,
  signal: AbortSignal,
): Promise<Replayable> {
  const got = url.endsWith(".bin")
    ? await fetchPacked(url, signal)
    : await fetch(url, { signal });
  if (got instanceof Response) {
    if (!got.ok) throw new Error(failureText(got.status));
    return prepareDay((await got.json()) as ArchiveEvent);
  }
  return prepareDay(got as ArchiveEvent);
}

const BROKEN = "sswx-archive-worker-broken";
function workerBroken() {
  try {
    const at = Number(localStorage.getItem(BROKEN));
    return at > 0 && Date.now() - at < 7 * 86_400_000;
  } catch {
    return false;
  }
}
function markWorkerBroken() {
  try {
    localStorage.setItem(BROKEN, String(Date.now()));
  } catch {
    /* private mode */
  }
}

/** A failure the file itself reported: not worth a second try on the page's thread. */
class Reported extends Error {}

/**
 * One archive day, ready to replay.
 *
 * A worker fetches, parses and prepares it so opening a big day does not
 * freeze the page. Where a worker cannot be made, or breaks, the same work is
 * done on the page's thread, which is slower and still correct.
 */
export function loadArchive(
  url: string,
  signal: AbortSignal,
): Promise<Replayable> {
  if (typeof Worker === "undefined" || workerBroken())
    return onThisThread(url, signal);
  return new Promise<Replayable>((resolve, reject) => {
    let worker: Worker;
    // A worker that never answers (fix list 11: on some phones the module worker never starts
    // and raises no error) left the replay loading forever, so nothing played and picking
    // another day hung the same way. After a quiet spell the page's thread takes over, and the
    // device remembers to skip the worker for a week.
    let heard = false;
    const watchdog = window.setTimeout(() => {
      if (heard) return;
      markWorkerBroken();
      done();
      onThisThread(url, signal).then(resolve, reject);
    }, 10000);
    try {
      worker = new Worker(new URL("./load.worker.ts", import.meta.url), {
        type: "module",
      });
    } catch {
      clearTimeout(watchdog);
      onThisThread(url, signal).then(resolve, reject);
      return;
    }
    const done = () => {
      clearTimeout(watchdog);
      signal.removeEventListener("abort", stop);
      worker.terminate();
    };
    const stop = () => {
      done();
      reject(new DOMException("Aborted", "AbortError"));
    };
    signal.addEventListener("abort", stop);
    worker.onmessage = (e: MessageEvent<LoadReply>) => {
      heard = true;
      if ("started" in e.data) return;
      done();
      if (e.data.ok) resolve(e.data.replay);
      else reject(new Reported(e.data.message));
    };
    worker.onerror = (e) => {
      e.preventDefault();
      done();
      onThisThread(url, signal).then(resolve, reject);
    };
    worker.postMessage({
      url: new URL(url, location.href).href,
    } satisfies LoadRequest);
  });
}
