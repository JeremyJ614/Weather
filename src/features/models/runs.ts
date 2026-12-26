import { fill } from "@/lib/models/tpl";
import { inColors } from "@/lib/colors/cv";
/**
 * Loads a model's run list for the viewer, and never dead-ends (A1, 2026-12-08): three tries
 * with growing patience, then the last copy that worked on this device (kept a week), so a bad
 * minute at our server or NOAA shows the saved list with an honest note instead of a blank page.
 * The viewer keeps asking in the background until the answer is live again.
 */
export type RunFrom = "live" | "estimated" | "saved";

type Loadable = { cycles: string[]; params: unknown[]; status?: string };
const KEY = (model: string) => `sswx.run.v3.${model}`;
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

/** What a run's answer says about its files and hours (/api/models/run). */
export type RunFiles = {
  /** The model file's address, read and drawn on this device, and a second place to read it. */
  tpl: string | null;
  tpl2?: string;
  hours: number[];
  /** Runs that stop sooner (the RRFS and the Euro between main runs). */
  short?: { cycles: number[]; hours: number[] };
  /** Steps every 15 minutes, for the fields that have them. */
  fine?: { hours: number[]; tpl: string };
};
type Shown = {
  hours?: number[];
  late?: boolean;
  coarse?: boolean;
  file?: string;
  fine?: boolean;
};

/** The hours to step through: the field's own where it has fewer, every 15 minutes when asked. */
export function hoursFor(
  r: RunFiles,
  cycle: string,
  p: Shown,
  quarter = false,
) {
  const all =
    quarter && p.fine && r.fine
      ? r.fine.hours
      : (p.hours ??
        (r.short?.cycles.includes(+cycle.slice(8)) ? r.short.hours : r.hours));
  // Asking for an hour that never exists looked like a run that wasn't out yet, and stepped the
  // map back run after run (2026-12-26).
  return p.late ? all.filter((h) => h > 0) : all;
}

/** Where an hour's file is, and the second place it can be read from where there is one. */
export function fileFor(r: RunFiles, cycle: string, p: Shown, fh: number) {
  const at = (tpl: string) =>
    fill(
      // Fields built from many records read GFS's half-degree file (phone-sized downloads).
      p.coarse ? tpl.replace("0p25", "0p50") : tpl,
      cycle.slice(0, 8),
      cycle.slice(8),
      fh,
      p.file,
    );
  return {
    url: at(fh % 1 && r.fine ? r.fine.tpl : r.tpl!),
    url2: r.tpl2 ? at(r.tpl2) : undefined,
  };
}

/** "F003", or "F003:15" between hours. */
export const hourTag = (h: number) =>
  `F${String(Math.floor(h)).padStart(3, "0")}${h % 1 ? `:${(h % 1) * 60}` : ""}`;

/** The key of a map of kinds: each kind's name with its own share of the field's colors. */
export const kindRamps = (p: {
  kinds?: string[];
  colors: string[];
  levels?: number[];
}) => {
  const n = p.levels?.length ?? 0;
  return (p.kinds ?? []).map((name, i) => ({
    name,
    colors: p.colors.slice(i * n, (i + 1) * n),
  }));
};
