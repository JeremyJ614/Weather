import type { L3Scan } from "@/lib/chasefilm/level3";

/** Reading NOAA's public radar archive: what a job asks for, and what comes back. */
export type L3Job = {
  id: number;
  url: string;
  site: string;
  what: "scan" | "motion";
  reach?: number;
  thin?: number;
};
export type L3Answer = {
  id: number;
  scan?: L3Scan;
  motion?: { e: number; n: number } | null;
  bytes?: number;
  error?: string;
  /** The network failed, not the file: worth asking again. */
  again?: boolean;
};

const fault = (e: unknown, again: boolean) =>
  Object.assign(new Error(e instanceof Error ? e.message : String(e)), {
    again,
  });

/** One file, whole. What it throws says whether asking again can help. */
export async function fetchFile(url: string, ms = 30_000): Promise<Uint8Array> {
  let r: Response;
  try {
    r = await fetch(url, { signal: AbortSignal.timeout(ms) });
    if (r.ok) return new Uint8Array(await r.arrayBuffer());
  } catch (e) {
    throw fault(e, true);
  }
  throw fault(
    `Radar archive ${r.status}`,
    r.status >= 500 || r.status === 429 || r.status === 408,
  );
}

export const failure = (id: number, e: unknown): L3Answer => ({
  id,
  error: e instanceof Error ? e.message : String(e),
  again: !!(e as { again?: boolean } | null)?.again,
});

export const pause = (ms: number) =>
  new Promise<void>((ok) => setTimeout(ok, ms));
