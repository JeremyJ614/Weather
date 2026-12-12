import { GIFEncoder, quantize, applyPalette } from "gifenc";

/**
 * Colors and writes each GIF frame for the Social Corner off the main thread (see `gifWorker.ts`),
 * so the page keeps drawing the next frame while this one is being quantized. Messages in:
 * {t: "frame", data, w, h, ms, fine} for each frame, then {t: "end"}.
 */
type In =
  | {
      t: "frame";
      data: Uint8ClampedArray;
      w: number;
      h: number;
      ms: number;
      fine: boolean;
    }
  | { t: "end" };

const gif = GIFEncoder();
self.onmessage = (e: MessageEvent<In>) => {
  const m = e.data;
  try {
    if (m.t === "frame") {
      const format = m.fine ? "rgb565" : "rgb444";
      const palette = quantize(m.data, 256, { format });
      gif.writeFrame(applyPalette(m.data, palette, format), m.w, m.h, {
        palette,
        delay: m.ms,
      });
      self.postMessage({ t: "ack" });
    } else {
      gif.finish();
      const bytes = gif.bytes().slice();
      self.postMessage({ t: "done", bytes }, [bytes.buffer]);
    }
  } catch (err) {
    self.postMessage({
      t: "error",
      error: err instanceof Error ? err.message : String(err),
    });
  }
};
