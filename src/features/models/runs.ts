import { inColors } from "@/lib/colors/cv";
/**
 * Loads a model's run list for the viewer, and never dead-ends (A1, 2026-12-08): three tries
 * with growing patience, then the last copy that worked on this device (kept a week), so a bad
 * minute at our server or NOAA shows the saved list with an honest note instead of a blank page.
 * The viewer keeps asking in the background until the answer is live again.
 */
export type RunFrom = "live" | "estimated" | "saved";

type Loadable = { cycles: string[]; params: unknown[]; status?: string };
const KEY = (model: string) => `sswx.run.v2.${model}`;
const KEEP = 7 * 86400_000;
const TRIES = [9000, 12000, 15000];

function saved<T>(model: string): { run: T; at: number } | null {
  try {
    const raw = localStorage.getItem(KEY(model));
    if (!raw) return null;
    const d = JSON.parse(raw) as { run: T; at: number };
    return Date.now() - d.at < KEEP ? d : null;
  } catch {
    return null;
  }
}

/**
 * `onEarly` is called with the saved copy if the live answer hasn't come after 2.5 seconds, so
 * a slow server shows something at once; the live answer still replaces it when it arrives.
 */
export async function fetchRun<T extends Loadable>(
  model: string,
  signal?: AbortSignal,
  onEarly?: (e: { run: T; from: RunFrom; at: number }) => void,
): Promise<{ run: T; from: RunFrom; at: number }> {
  const early = setTimeout(() => {
    const old = saved<T>(model);
    if (old) onEarly?.({ run: old.run, from: "saved", at: old.at });
  }, 2500);
  try {
    return await load<T>(model, signal);
  } finally {
    clearTimeout(early);
  }
}

async function load<T extends Loadable>(
  model: string,
  signal?: AbortSignal,
): Promise<{ run: T; from: RunFrom; at: number }> {
  for (let k = 0; k < TRIES.length; k++) {
    if (signal?.aborted) throw new Error("aborted");
    try {
      const r = await fetch(inColors(`/api/models/run?model=${model}`), {
        signal: AbortSignal.any
          ? AbortSignal.any([
              AbortSignal.timeout(TRIES[k]),
              ...(signal ? [signal] : []),
            ])
          : AbortSignal.timeout(TRIES[k]),
      });
      if (r.ok) {
        const run = (await r.json()) as T;
        if (run.cycles?.length && run.params?.length) {
          const at = Date.now();
          // Only a confirmed answer is worth keeping; a guessed list would outlive the guess.
          if (run.status === "live" || run.status === undefined)
            try {
              localStorage.setItem(KEY(model), JSON.stringify({ run, at }));
            } catch {}
          const from: RunFrom =
            run.status === "estimated"
              ? "estimated"
              : run.status === "saved"
                ? "saved"
                : "live";
          return { run, from, at };
        }
      }
    } catch {
      if (signal?.aborted) throw new Error("aborted");
    }
    if (k < TRIES.length - 1)
      await new Promise((ok) => setTimeout(ok, 800 * 2 ** k));
  }
  const old = saved<T>(model);
  if (old) return { run: old.run, from: "saved", at: old.at };
  throw new Error("no run list");
}
