import {
  gifSink,
  mp4Sink,
  recordSink,
  type Sink,
} from "@/features/share/motion";
import type { TvHandle } from "@/features/tv/capture";
import { gifWorkerSink } from "./gifWorker";
import { fileScale, type Kind } from "./size";

export type { Kind };

/**
 * Jay's Social Corner: the picture, GIF or video of a Weather Center TV screen, made on the
 * device from the framed page's capture handle (`features/tv/capture.ts`). Nothing is queued:
 * a picture takes seconds, a clip takes about as long as it plays.
 */
export type Made = { blob: Blob; w: number; h: number; ext: string };

/** Frames a second: smooth video, and a GIF at 12.5 (an 80 ms delay is what GIF players keep exact). */
const FPS_STD = 24;
const FPS_HIGH = 30;
const FPS_GIF = 12.5;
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
    /**
     * Where the frames go instead of this browser's own encoders (the server render, which
     * hands each frame to ffmpeg). Called once the file's size and rate are known.
     */
    sink?: (w: number, h: number, fps: number) => Sink;
    /**
     * Only frames `from` up to `to` of the clip (the server render splits a clip across several
     * browsers, each drawing its own part). The page's clock jumps to `from` first.
     */
    from?: number;
    to?: number;
    /** How much of `secs`, at the end, is the brand kit's end card (videos only). */
    end?: number;
    /**
     * An MP4 writer that keeps its finished parts on this device (`resume.ts`): a video that was
     * stopped starts again at `had` instead of zero. Null when this device can't.
     */
    keep?: (
      w: number,
      h: number,
      fps: number,
      frames: number,
    ) => Promise<(Sink & { had: number }) | null>;
  },
): Promise<Made> {
  if (o.kind === "image") {
    o.progress(0.1, "Drawing the map at full size");
    const c = await h.snap(o.scale, o.brand);
    o.progress(0.9, "Saving the picture");
    return { blob: await png(c), w: c.width, h: c.height, ext: "png" };
  }

  o.progress(0.02, "Getting ready");
  // Frames come at a fixed rate and the page's clock moves exactly one frame each time, so the
  // file plays smoothly however slowly the device draws (a phone at full size manages a few
  // frames a second; recorded in real time that played back as a slideshow).
  const fps = o.kind === "gif" ? FPS_GIF : o.scale > 1 ? FPS_HIGH : FPS_STD;
  const mo = await h.begin(fileScale(o.kind, o.scale > 1, h.size()), o.brand, {
    fps,
  });
  const { w, h: ht } = mo;
  // A fixed count of frames; where the clock could not be taken, as many as `secs` of real time allow.
  const all = Math.max(1, Math.round(o.secs * fps));
  const tail =
    o.kind === "video" && o.end
      ? Math.min(all - 1, Math.round(o.end * fps))
      : 0;
  const story = all - tail;
  let had = 0;
  let sink: Sink | null;
  let ow = w;
  let oh = ht;
  let ext = o.kind === "gif" ? "gif" : "mp4";
  if (o.sink) sink = o.sink(w, ht, fps);
  else if (o.kind === "gif") {
    // Colored in a worker where there is one, so the page keeps drawing the next frame meanwhile.
    const fine = w * ht <= 700_000;
    sink = gifWorkerSink(w, ht, fine) ?? (await gifSink(w, ht, fine));
  } else {
    ext = "mp4";
    const kept = mo.fixed
      ? await o.keep?.(even(w), even(ht), fps, all).catch(() => null)
      : null;
    had = kept?.had ?? 0;
    sink = kept ?? (await mp4Sink(even(w), even(ht), fps));
    if (!sink) {
      ow = even(w * 0.75);
      oh = even(ht * 0.75);
      sink = await mp4Sink(ow, oh, fps);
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
  const step = 1000 / fps;
  const every = Math.round(fps * 10);
  const from = mo.fixed ? Math.min(all - 1, Math.max(0, o.from ?? had)) : 0;
  const frames =
    mo.fixed && o.to ? Math.min(all, Math.max(from + 1, o.to)) : all;
  // A stopped video shows how much of the whole is done; a server's part counts only its own.
  const base = had ? 0 : from;
  const total = (story / fps) * 1000;
  const put = async (c: HTMLCanvasElement, ms: number) => {
    if (small) small.getContext("2d")!.drawImage(c, 0, 0, ow, oh);
    await sink.add(small ?? c, ms);
  };
  const t0 = performance.now();
  let last = t0;
  let lastRefresh = t0;
  let n = from;
  let page: HTMLCanvasElement | null = null;
  try {
    if (from > 0) await mo.seek(Math.min(from, story - 1), every);
    // Starting inside the end card: it is drawn on the story's last picture.
    if (from >= story) page = await mo.frame();
    while (
      (mo.fixed
        ? n < Math.min(frames, story)
        : performance.now() - t0 < total) &&
      !o.cancelled()
    ) {
      const c = (page = await mo.frame());
      const now = performance.now();
      const ms = mo.fixed ? step : Math.max(40, Math.min(1000, now - last));
      last = now;
      await put(c, ms);
      n++;
      // A map that comes out one flat color would make an empty file: say so before wasting the time.
      const b = mo.blank();
      if (b.frames >= 3 && b.flat === b.frames && n - from === b.frames)
        throw new Error(
          "The map did not draw on this device, so the clip would be empty. Try Standard quality, close other tabs and try again.",
        );
      // A screen that should move (a globe) but drew the same picture for a second and a half
      // would make a frozen file (bug 309): stop and say so instead.
      if (
        mo.fixed &&
        b.live > 0 &&
        b.live === Math.max(12, Math.round(fps * 1.5)) &&
        b.moved === 0
      )
        throw new Error(
          "The globe stopped moving, so the clip was not made (it would come out frozen). Try again, and if it happens twice, tell the developer which screen and device.",
        );
      o.progress(
        Math.min(
          0.95,
          mo.fixed ? (n - base) / (frames - base) : (now - t0) / total,
        ),
        `${n} frames`,
      );
      // The overlay's counters and clocks move: draw it again every ten seconds of the clip.
      if (mo.fixed ? n % every === 0 : now - lastRefresh > 10_000) {
        await mo.refresh();
        lastRefresh = performance.now();
        last = lastRefresh; // the redraw's pause is not part of the clip
      }
    }
    if (tail && page && !o.cancelled()) {
      const { endCard } = await import("./endcard");
      const card = await endCard(h.kit(), w, ht, page);
      const stop = mo.fixed ? frames : all;
      for (let i = mo.fixed ? n : story; i < stop && !o.cancelled(); i++) {
        await put(card.draw((i - story + 1) / fps, tail / fps), step);
        n++;
        o.progress(
          Math.min(0.96, mo.fixed ? (n - base) / (frames - base) : 0.96),
          "The end card",
        );
      }
    }
    if (o.cancelled()) throw new Error("Cancelled.");
    o.progress(0.97, "Finishing the file");
    const blob = await sink.done();
    return { blob, w: ow, h: oh, ext: ext === "webm" ? "webm" : ext };
  } finally {
    mo.end();
    (sink as { abort?: () => void }).abort?.(); // a cancelled or failed GIF frees its worker
  }
}
