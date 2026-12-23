import type { HerCard } from "@/lib/brief/her";
import {
  gifSink,
  mp4Sink,
  recordSink,
  type Sink,
} from "@/features/share/motion";
import { CLIP_SECS, drawHer, H, W } from "./herArt";

type Pal = Record<string, string>;
/** The still picture: everything built, between lightning flashes. */
export const STILL = 6;

export const longDate = (d: string) =>
  new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
const even = (n: number) => Math.round(n / 2) * 2;

function frame(card: HerCard, pal: Pal, sec: number, scale: number) {
  const c = document.createElement("canvas");
  c.width = even(W * scale);
  c.height = even(H * scale);
  const x = c.getContext("2d")!;
  x.scale(c.width / W, c.height / H);
  drawHer(x, card, sec, pal);
  return c;
}

export function download(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

/** Andrea's picture, GIF or video, made on this device. */
export async function make(
  kind: "png" | "gif" | "video",
  card: HerCard,
  pal: Pal,
  progress: (p: number) => void,
): Promise<[Blob, string]> {
  const base = `andrea-weather-${card.date}`;
  if (kind === "png") {
    const c = frame(card, pal, STILL, 2);
    const b = await new Promise<Blob | null>((ok) => c.toBlob(ok, "image/png"));
    if (!b) throw new Error("The picture came out empty.");
    return [b, `${base}.png`];
  }
  const gif = kind === "gif";
  const fps = gif ? 12.5 : 30,
    scale = gif ? 2 / 3 : 1;
  const w = even(W * scale),
    h = even(H * scale);
  let sink: Sink | null,
    ext = gif ? "gif" : "mp4";
  if (gif) {
    // One shared palette from three moments of the clip, so colors hold steady.
    const sample = [1.4, 3.6, STILL].map((t) =>
      frame(card, pal, t, scale).getContext("2d")!.getImageData(0, 0, w, h),
    );
    sink = await gifSink(w, h, true, sample);
  } else {
    sink = await mp4Sink(w, h, fps);
    if (!sink) {
      sink = recordSink(w, h);
      ext = "webm";
    }
  }
  if (!sink) throw new Error("This browser can't make video. Try the GIF.");
  const n = Math.round(CLIP_SECS * fps);
  for (let i = 0; i < n; i++) {
    await sink.add(frame(card, pal, i / fps, scale), 1000 / fps);
    progress((i + 1) / n);
    if (i % 4 === 3) await new Promise((r) => setTimeout(r, 0)); // let the page breathe
  }
  const blob = await sink.done();
  // The fallback recorder makes MP4 where the browser can, WebM otherwise: name the file by what it is.
  if (!gif) ext = blob.type.includes("mp4") ? "mp4" : "webm";
  return [blob, `${base}.${ext}`];
}
