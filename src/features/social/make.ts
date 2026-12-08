import {
  gifSink,
  mp4Sink,
  recordSink,
  type Sink,
} from "@/features/share/motion";
import type { TvHandle } from "@/features/tv/capture";
import { fileScale, type Kind } from "./size";

export type { Kind };

/**
 * Jay's Social Corner: the picture, GIF or video of a Weather Center TV screen, made on the
 * device from the framed page's capture handle (`features/tv/capture.ts`). Nothing is queued:
 * a picture takes seconds, a clip takes about as long as it plays.
 */
export type Made = { blob: Blob; w: number; h: number; ext: string };

const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);
const png = (c: HTMLCanvasElement) =>
  new Promise<Blob>((ok, no) =>
    c.toBlob(
      (b) => (b ? ok(b) : no(new Error("The picture came out empty."))),
      "image/png",
    ),
  );

export async function makeFile(
  h: TvHandle,
  o: {
    kind: Kind;
    /** 2 = twice the page's size (2160 wide on a 1080 page), 1 = the page's own size. */
    scale: number;
    secs: number;
    brand: boolean;
    progress: (p: number, note: string) => void;
    cancelled: () => boolean;
  },
): Promise<Made> {
  if (o.kind === "image") {
    o.progress(0.1, "Drawing the map at full size");
    const c = await h.snap(o.scale, o.brand);
    o.progress(0.9, "Saving the picture");
    return { blob: await png(c), w: c.width, h: c.height, ext: "png" };
  }

  o.progress(0.02, "Getting ready");
  const mo = await h.begin(fileScale(o.kind, o.scale > 1, h.size()), o.brand);
  const { w, h: ht } = mo;
  let sink: Sink | null;
  let ow = w;
  let oh = ht;
  let ext = "gif";
  if (o.kind === "gif") sink = await gifSink(w, ht, w * ht <= 700_000);
  else {
    ext = "mp4";
    sink = await mp4Sink(even(w), even(ht), 15);
    if (!sink) {
      ow = even(w * 0.75);
      oh = even(ht * 0.75);
      sink = await mp4Sink(ow, oh, 15);
    }
    if (!sink) {
      ow = w;
      oh = ht;
      sink = recordSink(w, ht);
      ext = "webm";
    }
  }
  if (!sink) {
    mo.end();
    throw new Error("This browser can't make video. Try a GIF or a picture.");
  }
  const small = ow !== w || oh !== ht ? document.createElement("canvas") : null;
  if (small) {
    small.width = ow;
    small.height = oh;
  }
  const total = o.secs * 1000;
  const t0 = performance.now();
  let last = t0;
  let lastRefresh = t0;
  let n = 0;
  try {
    while (performance.now() - t0 < total && !o.cancelled()) {
      const c = await mo.frame();
      const now = performance.now();
      const ms = Math.max(40, Math.min(1000, now - last));
      last = now;
      let f = c;
      if (small) {
        small.getContext("2d")!.drawImage(c, 0, 0, ow, oh);
        f = small;
      }
      await sink.add(f, ms);
      n++;
      // A map that comes out one flat color would make an empty file: say so before wasting the time.
      const b = mo.blank();
      if (b.frames >= 3 && b.flat === b.frames && n === b.frames)
        throw new Error(
          "The map did not draw on this device, so the clip would be empty. Try Standard quality, close other tabs and try again.",
        );
      o.progress(Math.min(0.95, (now - t0) / total), `${n} frames`);
      if (now - lastRefresh > 10_000) {
        await mo.refresh();
        lastRefresh = performance.now();
        last = lastRefresh; // the redraw's pause is not part of the clip
      }
    }
    if (o.cancelled()) throw new Error("Cancelled.");
    o.progress(0.97, "Finishing the file");
    const blob = await sink.done();
    return { blob, w: ow, h: oh, ext: ext === "webm" ? "webm" : ext };
  } finally {
    mo.end();
  }
}
