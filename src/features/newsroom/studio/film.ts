import {
  SHAPES,
  type CamLook,
  type Shape,
  type Wants,
} from "@/lib/newsroom/show";
import { cuesOf, srt, voiced } from "@/lib/media/captions";
import { HZ, master, polish } from "@/lib/media/loud";
import { Movie, type Sound } from "@/lib/media/movie";
import { samples16, wav } from "@/lib/media/pack";
import { boardOf } from "../boards";
import type { Engine, Scene } from "../engine";
import { Footage } from "./cam";
import { Presenter } from "./presenter";
import { layoutOf } from "./layouts";
import { compose } from "./stage";
import { longOf, rawAt, scenesOf, voiceOf, type Take } from "./take";
import { Television } from "./yuv";

/**
 * Finishes a show (Newsroom 9.2). Every picture is drawn again at full size, one after another,
 * however long that takes, so nothing is ever dropped or blurred by a busy phone: the file is
 * exact even when the recording wasn't smooth.
 */
export const RATES = {
  p30: {
    name: "1080p, 29.97",
    note: "What most stations take",
    rate: [30000, 1001],
    k: 1,
  },
  p60: {
    name: "1080p, 59.94",
    note: "Smoothest motion, twice the size",
    rate: [60000, 1001],
    k: 1,
  },
  h60: {
    name: "720p, 59.94",
    note: "For ABC, FOX and ESPN stations",
    rate: [60000, 1001],
    k: 2 / 3,
  },
} as const;
export type Done = { file: File; name: string; note: string };

/** Something went wrong in a way worth telling the owner, in plain words. */
export class Trouble extends Error {}

const LEVELS = [
  ["avc1.640028", 1920 * 1088 * 30.1],
  ["avc1.64002a", 1920 * 1088 * 60.1],
  ["avc1.640033", Infinity],
  ["avc1.4d0028", 1920 * 1088 * 30.1],
  ["avc1.4d002a", 1920 * 1088 * 60.1],
  ["avc1.42e02a", Infinity],
] as const;
export async function pictureSetup(
  w: number,
  h: number,
  fps: number,
  bitrate: number,
) {
  if (typeof VideoEncoder === "undefined") return null;
  for (const [codec, most] of LEVELS) {
    if (w * h * fps > most) continue;
    const c: VideoEncoderConfig = {
      codec,
      width: w,
      height: h,
      bitrate,
      framerate: fps,
      bitrateMode: "variable",
      latencyMode: "quality",
      avc: { format: "avc" },
    };
    if ((await VideoEncoder.isConfigSupported(c).catch(() => null))?.supported)
      return c;
  }
  return null;
}
const AAC = {
  codec: "mp4a.40.2",
  sampleRate: HZ,
  numberOfChannels: 2,
  bitrate: 192000,
};
export const hasAac = async () =>
  typeof AudioEncoder !== "undefined" &&
  !!(await AudioEncoder.isConfigSupported(AAC).catch(() => null))?.supported;

/** Sound as AAC frames, and how many samples late the encoder makes it. */
async function aac(pcm: Float32Array) {
  const frames: Uint8Array[] = [];
  let setup: Uint8Array | undefined;
  let bad: unknown = null;
  const enc = new AudioEncoder({
    output: (c, meta) => {
      const u = new Uint8Array(c.byteLength);
      c.copyTo(u);
      frames.push(u);
      const d = meta?.decoderConfig?.description;
      if (d && !setup)
        setup = ArrayBuffer.isView(d)
          ? new Uint8Array(
              d.buffer.slice(
                d.byteOffset,
                d.byteOffset + d.byteLength,
              ) as ArrayBuffer,
            )
          : new Uint8Array((d as ArrayBuffer).slice(0));
    },
    error: (e) => (bad = e),
  });
  enc.configure(AAC);
  const step = 4800;
  for (let at = 0; at < pcm.length; at += step) {
    const x = pcm.subarray(at, at + step);
    const data = new Float32Array(x.length * 2);
    data.set(x);
    data.set(x, x.length);
    const a = new AudioData({
      format: "f32-planar",
      sampleRate: HZ,
      numberOfFrames: x.length,
      numberOfChannels: 2,
      timestamp: Math.round((at / HZ) * 1e6),
      data,
    });
    enc.encode(a);
    a.close();
  }
  await enc.flush();
  enc.close();
  if (bad) throw bad;
  // 48 kHz, two channels, low complexity: the same two bytes from every encoder that leaves them out.
  return { frames, setup: setup ?? Uint8Array.of(0x11, 0x90) };
}
/** Every AAC encoder starts a little late, each by its own amount: ask this one with a click. */
async function lateness(
  setup: Uint8Array,
  make: (x: Float32Array) => ReturnType<typeof aac>,
) {
  try {
    const click = new Float32Array(HZ / 2);
    for (let i = 0; i < 64; i++)
      click[9600 + i] = 0.9 * Math.sin((Math.PI * i) / 64);
    const { frames } = await make(click);
    const heard: Float32Array[] = [];
    const dec = new AudioDecoder({
      output: (a) => {
        const x = new Float32Array(a.numberOfFrames);
        a.copyTo(x, { planeIndex: 0, format: "f32-planar" });
        heard.push(x);
        a.close();
      },
      error: () => {},
    });
    dec.configure({ ...AAC, description: setup });
    frames.forEach((data, i) =>
      dec.decode(
        new EncodedAudioChunk({
          type: "key",
          timestamp: Math.round(((i * 1024) / HZ) * 1e6),
          data,
        }),
      ),
    );
    await dec.flush();
    dec.close();
    let [at, top, spot] = [0, 0, -1];
    for (const x of heard)
      for (const v of x) {
        if (Math.abs(v) > top) [top, spot] = [Math.abs(v), at];
        at++;
      }
    const late = spot - 9632;
    return top > 0.2 && late > 0 && late < 4096 ? late : 0;
  } catch {
    return 0;
  }
}

/** Lets the page breathe without a hidden tab's slow timers. */
const breath = () =>
  new Promise<void>((ok) => {
    const c = new MessageChannel();
    c.port1.onmessage = () => {
      c.port1.close();
      ok();
    };
    c.port2.postMessage(0);
  });

export async function finish(o: {
  engine: Engine;
  shape: Shape;
  take: Take;
  wants: Wants;
  /** How the presenter looks, when there is a camera. */
  cam: CamLook;
  /** The picture being made, on screen. */
  canvas: HTMLCanvasElement;
  stem: string;
  signal: AbortSignal;
  onPart: (done: number, say: string) => void;
}): Promise<Done[]> {
  const { engine, take, wants, canvas, stem, signal, onPart } = o;
  const { rate, k } = RATES[wants.rate];
  const fps = rate[0] / rate[1];
  const size = SHAPES[o.shape];
  const [w, h] = [
    Math.round((size.w * k) / 8) * 8,
    Math.round((size.h * k) / 2) * 2,
  ];
  const setup = await pictureSetup(
    w,
    h,
    fps,
    wants.mbps * 1e6 * (fps > 40 ? (k < 1 ? 1 : 1.5) : 1),
  );
  if (!setup)
    throw new Trouble(
      "This browser can't make H.264 video. Chrome on a phone or computer can.",
    );
  const scenes = scenesOf(take, wants.hold);
  const long = longOf(take) + wants.hold;
  const out: Done[] = [];
  const stop = () => {
    if (signal.aborted) throw new DOMException("Stopped", "AbortError");
  };

  // 1. The sound: joined, evened out, and at the loudness a station asks for.
  onPart(0, "Mixing the sound");
  let pcm: Float32Array = await voiceOf(take, wants.hold, wants.shift / 1000);
  let talk: boolean[] | undefined;
  if (take.voice) {
    talk = voiced(pcm);
    pcm = master(
      wants.polish ? polish(pcm) : pcm,
      wants.lkfs,
      wants.lkfs > -20 ? -1 : -2,
    );
  }
  // Sound and picture end on the same frame.
  const total = Math.round(long * fps);
  pcm = pcm.subarray(0, Math.round((total / fps) * HZ));
  stop();
  const mp4 = !take.voice || (await hasAac());
  let track: Sound | null = null;
  let bits: { bytes: Uint8Array; until: number }[] = [];
  if (take.voice || wants.lkfs < -20) {
    // A silent show still carries a silent track: many station systems refuse a file without one.
    if (mp4 && (await hasAac())) {
      const first = await aac(new Float32Array(4800));
      const late = await lateness(first.setup, aac);
      const x = late ? pcm.subarray(late) : pcm;
      const made = await aac(x);
      track = { kind: "aac", hz: HZ, channels: 2, setup: made.setup };
      bits = made.frames.map((bytes, i) => ({ bytes, until: (i * 1024) / HZ }));
    } else {
      track = { kind: "pcm", hz: HZ, channels: 2 };
      const all = new Uint8Array(samples16(pcm).buffer);
      const step = HZ * 4;
      for (let at = 0; at < all.length; at += step)
        bits.push({ bytes: all.subarray(at, at + step), until: at / step });
    }
  }
  const kind = track?.kind === "pcm" ? "mov" : "mp4";

  // 2. The pictures, once with titles and once without if asked.
  const passes = wants.clean ? [false, true] : [false];
  [canvas.width, canvas.height] = [w, h];
  const tv = new Television(w, h);
  const film = take.film ? new Footage(take.film) : null;
  const presenter = film ? new Presenter(o.cam) : null;
  await presenter?.ready((k) =>
    onPart(0, `Getting the cut-out helper, ${Math.round(k * 100)}%`),
  );
  /** One moment of the show, presenter and all. */
  const draw = async (c: HTMLCanvasElement, T: number, steady?: number) => {
    const pic = await film?.at(rawAt(take, T));
    const who =
      pic && presenter
        ? presenter.of(
            pic,
            pic.displayWidth,
            pic.displayHeight,
            h * 1.2,
            steady,
          )
        : null;
    compose(engine, c, scenes, T, who, engine.crew);
  };
  const began = performance.now();
  engine.setBusy(true);
  try {
    for (const [p, bare] of passes.entries()) {
      let movie: Movie | null = null;
      let [next, n, bad, rested] = [0, 0, null as unknown, 0];
      const enc = new VideoEncoder({
        output: (c, meta) => {
          const d = meta?.decoderConfig?.description;
          if (!movie && d) {
            const avcC = ArrayBuffer.isView(d)
              ? new Uint8Array(
                  d.buffer.slice(
                    d.byteOffset,
                    d.byteOffset + d.byteLength,
                  ) as ArrayBuffer,
                )
              : new Uint8Array((d as ArrayBuffer).slice(0));
            movie = new Movie(kind, { w, h, rate, setup: avcC }, track);
          }
          if (!movie) return;
          // Sound and picture lie side by side, a second of each at a time.
          if (n % Math.round(fps) === 0)
            while (next < bits.length && bits[next].until < n / fps + 1)
              movie.sound(bits[next++].bytes);
          const u = new Uint8Array(c.byteLength);
          c.copyTo(u);
          movie.picture(u, c.type === "key");
          n++;
        },
        error: (e) => (bad = e),
      });
      enc.configure(setup);
      engine.setBare(bare);
      try {
        for (let i = 0; i < total; i++) {
          stop();
          if (bad) throw bad;
          await draw(canvas, Math.min(long - 0.001, i / fps));
          const f = tv.frame(
            canvas,
            Math.round((i / fps) * 1e6),
            Math.round(1e6 / fps),
          );
          enc.encode(f, { keyFrame: i % Math.round(fps) === 0 });
          f.close();
          while (enc.encodeQueueSize > 3 && !bad)
            await new Promise((ok) =>
              enc.addEventListener("dequeue", ok, { once: true }),
            );
          // The page gets a turn twenty times a second, however slow each picture is.
          if (performance.now() - rested < 50) continue;
          rested = performance.now();
          const part = (p + i / total) / passes.length;
          const left =
            ((performance.now() - began) / Math.max(part, 0.001)) * (1 - part);
          onPart(
            part,
            i > fps
              ? `About ${Math.max(1, Math.round(left / 1000))} seconds left`
              : "Drawing every picture",
          );
          await breath();
        }
        await enc.flush();
        if (bad) throw bad;
      } finally {
        engine.setBare(false);
        if (enc.state !== "closed") enc.close();
      }
      const done = movie as Movie | null;
      if (!done)
        throw new Trouble("The video couldn't be made on this device.");
      while (next < bits.length) done.sound(bits[next++].bytes);
      const blob = done.finish(take.made);
      out.push({
        file: new File([blob], `${stem}${bare ? "-clean" : ""}.${kind}`, {
          type: blob.type,
        }),
        name: bare ? "Clean copy" : "The show",
        note: `${w} × ${h}, ${fps.toFixed(2)}, H.264${bare ? ", no titles" : ""}${kind === "mov" ? ", uncompressed sound" : ""}`,
      });
    }

    // 3. Everything that goes with it.
    onPart(1, "Captions, pictures and script");
    let at = 0;
    const parts = take.clips.map((c) => ({
      words: c.words,
      a: at,
      b: (at += c.b - c.a),
    }));
    const cues = cuesOf(parts, talk);
    if (cues.length)
      out.push({
        file: new File([srt(cues)], `${stem}-captions.srt`, {
          type: "application/x-subrip",
        }),
        name: "Captions",
        note: `${cues.length} captions, ${take.voice ? "timed to your voice" : "timed to the script"}`,
      });
    out.push({
      file: new File([rundown(take, scenes)], `${stem}-script.txt`, {
        type: "text/plain",
      }),
      name: "Rundown and script",
      note: "Every board with its time and words",
    });
    if (take.voice)
      out.push({
        file: new File([wav(pcm)], `${stem}-voice.wav`, { type: "audio/wav" }),
        name: "Voice alone",
        note: `48 kHz, ${wants.lkfs} LKFS`,
      });
    if (film) {
      const still = document.createElement("canvas");
      [still.width, still.height] = [size.w, size.h];
      let from = 0;
      for (const [i, s] of scenes.entries()) {
        stop();
        await draw(still, from + Math.min(s.secs - 0.1, 3), 0);
        const pic = await new Promise<Blob | null>((ok) =>
          still.toBlob(ok, "image/jpeg", 0.94),
        );
        const nn = String(i + 1).padStart(2, "0");
        if (pic && layoutOf(s, o.cam.cut) !== "off")
          out.push({
            file: new File([pic], `${stem}-you-${nn}.jpg`, {
              type: "image/jpeg",
            }),
            name: `You, ${(boardOf(s.board)?.name ?? "").toLowerCase()}`,
            note: `A picture for the station's page or a thumbnail, at ${clockOf(from)}`,
          });
        from += s.secs;
      }
    }
    let when = 0;
    for (const [i, s] of scenes.entries()) {
      stop();
      const pic = await engine.picture(
        [s],
        Math.max(0.1, Math.min(s.secs - 0.2, 6)),
      );
      const nn = String(i + 1).padStart(2, "0");
      out.push({
        file: new File([pic], `${stem}-${nn}-${s.board}.png`, {
          type: "image/png",
        }),
        name: boardOf(s.board)?.name ?? s.board,
        note: `Picture ${nn}, at ${clockOf(when)}`,
      });
      when += s.secs;
    }
    return out;
  } finally {
    tv.close();
    film?.close();
    presenter?.close();
    engine.setBusy(false);
  }
}
const clockOf = (t: number) =>
  `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
export function rundown(take: Take, scenes: Scene[]) {
  let at = 0;
  const total = scenes.reduce((n, s) => n + s.secs, 0);
  return [
    `${take.place} forecast`,
    new Date(take.made).toLocaleString("en-US", {
      dateStyle: "full",
      timeStyle: "short",
    }),
    `Total running time ${clockOf(total)}`,
    "",
    ...scenes.map((s, i) => {
      const line = `${clockOf(at)}  ${boardOf(s.board)?.name ?? s.board}  (${Math.round(s.secs)} seconds)\r\n${take.clips[i].words || "(no words)"}\r\n`;
      at += s.secs;
      return line;
    }),
  ].join("\r\n");
}
