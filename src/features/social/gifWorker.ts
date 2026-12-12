import type { Sink } from "@/features/share/motion";

/** Frames waiting in the worker at once: enough to keep it busy, few enough to bound memory. */
const AHEAD = 3;

/**
 * A GIF sink whose coloring and encoding run in a worker (Social Corner clips). On the main thread
 * a frame's color search took 70 to 700 ms, during which the page drew nothing; here the main
 * thread only copies the pixels, so drawing and encoding overlap. Null where there are no workers.
 */
export function gifWorkerSink(
  w: number,
  h: number,
  fine: boolean,
): (Sink & { abort: () => void }) | null {
  if (typeof Worker !== "function") return null;
  let worker: Worker;
  try {
    worker = new Worker(new URL("./gif.worker.ts", import.meta.url), {
      type: "module",
    });
  } catch {
    return null;
  }
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.imageSmoothingQuality = "high";
  let inFlight = 0;
  let failed: Error | null = null;
  const room: (() => void)[] = [];
  let finish: ((b: Blob) => void) | null = null;
  const wake = () => room.splice(0).forEach((f) => f());
  worker.onmessage = (
    e: MessageEvent<{ t: string; bytes?: Uint8Array; error?: string }>,
  ) => {
    const m = e.data;
    if (m.t === "ack") {
      inFlight--;
      wake();
    } else if (m.t === "done" && m.bytes) {
      finish?.(new Blob([m.bytes as BlobPart], { type: "image/gif" }));
    } else {
      failed = new Error(m.error || "The GIF could not be made.");
      wake();
      finish?.(new Blob());
    }
  };
  worker.onerror = () => {
    failed = new Error("The GIF maker could not start.");
    wake();
    finish?.(new Blob());
  };
  return {
    add: async (f, ms) => {
      while (inFlight >= AHEAD && !failed)
        await new Promise<void>((ok) => room.push(ok));
      if (failed) throw failed;
      g.drawImage(f, 0, 0, w, h);
      const { data } = g.getImageData(0, 0, w, h);
      inFlight++;
      worker.postMessage({ t: "frame", data, w, h, ms, fine }, [data.buffer]);
    },
    done: () =>
      new Promise<Blob>((ok, no) => {
        if (failed) return no(failed);
        finish = (b) => {
          worker.terminate();
          if (failed) no(failed);
          else ok(b);
        };
        worker.postMessage({ t: "end" });
      }),
    abort: () => worker.terminate(),
  };
}
