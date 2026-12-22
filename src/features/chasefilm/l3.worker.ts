import { decompress } from "bz2";
import { readLevel3, readMotion, type L3Scan } from "@/lib/chasefilm/level3";

/**
 * Fetches one radar file from NOAA's public archive and unpacks it away from the page, so the
 * replay never stutters while its scans arrive. The scan's bytes are handed over, not copied.
 */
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
};

self.onmessage = async (e: MessageEvent<L3Job>) => {
  const { id, url, site, what, reach, thin } = e.data;
  try {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`Radar archive ${r.status}`);
    const file = new Uint8Array(await r.arrayBuffer());
    if (what === "motion") {
      self.postMessage({ id, motion: readMotion(file), bytes: file.length });
      return;
    }
    const scan = readLevel3(file, site, (b) => decompress(b, false), {
      reach,
      thin,
    });
    self.postMessage(
      { id, scan, bytes: file.length },
      { transfer: [scan.data.buffer as ArrayBuffer] },
    );
  } catch (err) {
    self.postMessage({
      id,
      error: err instanceof Error ? err.message : String(err),
    });
  }
};
