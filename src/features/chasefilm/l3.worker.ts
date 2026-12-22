import { decompress } from "bz2";
import { readLevel3, readMotion } from "@/lib/chasefilm/level3";
import { failure, fetchFile, type L3Answer, type L3Job } from "./archive";

/**
 * Fetches one radar file from NOAA's public archive and unpacks it away from the page, so the
 * replay never stutters while its scans arrive. The scan's bytes are handed over, not copied.
 */
self.onmessage = async (e: MessageEvent<L3Job>) => {
  const { id, url, site, what, reach, thin } = e.data;
  try {
    const file = await fetchFile(url);
    if (what === "motion") {
      self.postMessage({
        id,
        motion: readMotion(file),
        bytes: file.length,
      } satisfies L3Answer);
      return;
    }
    const scan = readLevel3(file, site, (b) => decompress(b, false), {
      reach,
      thin,
    });
    self.postMessage({ id, scan, bytes: file.length } satisfies L3Answer, {
      transfer: [scan.data.buffer as ArrayBuffer],
    });
  } catch (err) {
    self.postMessage(failure(id, err));
  }
};
// It runs. A worker that never says so is not waited for: the page does its work instead.
self.postMessage({ id: 0 } satisfies L3Answer);
