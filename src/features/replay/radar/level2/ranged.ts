/**
 * Reading the front of a radar volume in byte ranges (Z4 c02).
 *
 * The lowest scan is the first fifth or so of a volume, and a streamed download that is
 * cancelled once the scan is seen still pulls in whatever the connection had ahead of it.
 * Asking for the front in ranges means a fast link never downloads the rest, and a repeat
 * visit to the same radar can ask for about the size it needed last time in one request.
 *
 * The archive bucket answers `Range` and its CORS rules allow the header. A server that
 * ignores it (answers 200 with the whole file) is read as a plain stream, as before.
 *
 * Nothing is asked for ahead of the reader: the next range is only requested when the reader
 * comes back for more, so a scan that is already complete costs no extra request.
 */

export interface RangedOptions {
  /** Bytes in the first request: the best guess at the whole lowest scan. */
  first: number;
  /** Bytes in each request after it. */
  step: number;
  signal?: AbortSignal;
  /** For tests. */
  fetcher?: typeof fetch;
}

export interface Opened {
  /** The bytes of the file from the start, as far as the reader goes. */
  stream: ReadableStream<Uint8Array>;
  /** False when the server ignored `Range` and this is the whole file. */
  ranged: boolean;
}

/** Why a first request failed, so the caller can say it in words. */
export class RangeRefused extends Error {
  constructor(readonly status: number) {
    super(`The archive answered ${status}.`);
  }
}

export async function openRanged(
  url: string,
  opts: RangedOptions,
): Promise<Opened> {
  const fetcher = opts.fetcher ?? fetch;
  const ask = (start: number, length: number) =>
    fetcher(url, {
      signal: opts.signal,
      headers: { Range: `bytes=${start}-${start + length - 1}` },
    });

  const head = await ask(0, opts.first);
  if (head.status === 200) {
    if (!head.body) throw new RangeRefused(head.status);
    return { stream: head.body, ranged: false };
  }
  if (head.status !== 206) throw new RangeRefused(head.status);

  let offset = 0;
  let ended = false;
  let first: Uint8Array | null = new Uint8Array(await head.arrayBuffer());
  const stream = new ReadableStream<Uint8Array>(
    {
      async pull(ctl) {
        if (first) {
          const chunk = first;
          first = null;
          offset = chunk.length;
          if (chunk.length < opts.first) ended = true;
          ctl.enqueue(chunk);
          if (ended) ctl.close();
          return;
        }
        if (ended) {
          ctl.close();
          return;
        }
        const res = await ask(offset, opts.step);
        // Past the end of the file: the last request landed exactly on it.
        if (res.status === 416) {
          ended = true;
          ctl.close();
          return;
        }
        if (res.status !== 206 && res.status !== 200)
          throw new RangeRefused(res.status);
        const chunk = new Uint8Array(await res.arrayBuffer());
        offset += chunk.length;
        if (chunk.length < opts.step) ended = true;
        if (chunk.length) ctl.enqueue(chunk);
        if (ended) ctl.close();
      },
    },
    { highWaterMark: 0 },
  );
  return { stream, ranged: true };
}

const KNOWN = new Map<string, number>();
/** Before this radar has been read once: the front of a modern volume (about 3 to 6 MB for the lowest scan). */
const DEFAULT_FIRST = 2_000_000;
const STEP = 400_000;
const KiB64 = 64 * 1024;

/** What the lowest scan at this radar took last time, remembered for the next volume. */
export function rememberLowestScan(site: string, bytes: number) {
  if (bytes > 0) KNOWN.set(site, bytes);
}

/** The first request for a radar: a little more than it needed last time, or a default. */
export function firstRangeFor(site: string): { first: number; step: number } {
  const was = KNOWN.get(site);
  const want = was
    ? Math.min(14_000_000, Math.max(400_000, was * 1.15))
    : DEFAULT_FIRST;
  return { first: Math.ceil(want / KiB64) * KiB64, step: STEP };
}

/** Test hook. */
export function forgetLowestScans() {
  KNOWN.clear();
}
