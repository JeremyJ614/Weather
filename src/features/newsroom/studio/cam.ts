import { pictureSetup } from "./film";

/**
 * The camera (Newsroom 9.2b). Its pictures are kept as they come, each with its own time, and only
 * put with the graphics when the files are made: where the presenter stands can change afterward.
 */
export type Film = {
  data: Blob;
  /** When each picture was in front of the lens, in seconds of the raw recording. */
  t: number[];
  from: number[];
  long: number[];
  key: boolean[];
  codec: string;
  setup?: Uint8Array;
  w: number;
  h: number;
};
type Reader = ReadableStreamDefaultReader<VideoFrame>;
/** Hands over the camera's pictures one by one; only some browsers have it, and no types do. */
const Processor = (
  globalThis as {
    MediaStreamTrackProcessor?: new (o: { track: MediaStreamTrack }) => {
      readable: ReadableStream<VideoFrame>;
    };
  }
).MediaStreamTrackProcessor;
const FPS = 30;

export class Camera {
  readonly video = document.createElement("video");
  private enc: VideoEncoder | null = null;
  private setup: VideoEncoderConfig | null = null;
  private reader: Reader | null = null;
  private keeping = false;
  private parts: Blob[] = [];
  private fresh: Uint8Array<ArrayBuffer>[] = [];
  private size = 0;
  private film: Omit<Film, "data"> | null = null;
  /** The least time a picture took to get here: the best guess at when it was taken. */
  private late = Infinity;

  private constructor(private stream: MediaStream) {}
  static async open(o: { device?: string; back?: boolean } = {}) {
    const want = (device?: string): MediaStreamConstraints => ({
      video: {
        ...(device
          ? { deviceId: { exact: device } }
          : { facingMode: o.back ? "environment" : "user" }),
        width: { ideal: 1920 },
        height: { ideal: 1080 },
        frameRate: { ideal: FPS, max: FPS },
      },
    });
    const media = navigator.mediaDevices;
    const stream = await media
      .getUserMedia(want(o.device))
      .catch((e: Error) =>
        o.device && e.name !== "NotAllowedError"
          ? media.getUserMedia(want())
          : Promise.reject(e),
      );
    const c = new Camera(stream);
    c.video.muted = c.video.playsInline = true;
    c.video.srcObject = stream;
    await c.video.play();
    await c.fit();
    return c;
  }
  get device() {
    return this.stream.getVideoTracks()[0]?.getSettings().deviceId ?? "";
  }
  get w() {
    return this.video.videoWidth;
  }
  get h() {
    return this.video.videoHeight;
  }
  /** Picks how to keep pictures of this size; asked again when the phone is turned. */
  async fit() {
    const [w, h] = [this.w & ~1, this.h & ~1];
    const c = await pictureSetup(w, h, FPS, Math.max(5e6, w * h * 6.5));
    this.setup = c
      ? { ...c, latencyMode: "realtime" }
      : { codec: "vp8", width: w, height: h, bitrate: 12e6, framerate: FPS };
  }
  private take(f: VideoFrame, now: number) {
    const { enc, film } = this;
    const sec = f.timestamp / 1e6;
    // A phone that can't keep up loses a picture here and there, never the whole take.
    if (
      this.keeping &&
      enc?.state === "configured" &&
      film &&
      enc.encodeQueueSize < 5 &&
      Math.abs(f.displayWidth - film.w) < 3
    ) {
      this.late = Math.min(this.late, now - sec * 1000);
      const full = sec - this.lastKey > 1;
      if (full) this.lastKey = sec;
      enc.encode(f, { keyFrame: full });
    }
    f.close();
  }
  private lastKey = 0;
  begin() {
    const setup = this.setup;
    if (!setup) return;
    [this.parts, this.fresh, this.size, this.late, this.lastKey] = [
      [],
      [],
      0,
      Infinity,
      -1e9,
    ];
    const film: Omit<Film, "data"> = {
      t: [],
      from: [],
      long: [],
      key: [],
      codec: setup.codec,
      w: setup.width,
      h: setup.height,
    };
    this.film = film;
    this.enc = new VideoEncoder({
      output: (c, meta) => {
        const d = meta?.decoderConfig;
        if (d?.codec) film.codec = d.codec;
        if (d?.description && !film.setup)
          film.setup = ArrayBuffer.isView(d.description)
            ? new Uint8Array(
                (d.description.buffer as ArrayBuffer).slice(
                  d.description.byteOffset,
                  d.description.byteOffset + d.description.byteLength,
                ),
              )
            : new Uint8Array((d.description as ArrayBuffer).slice(0));
        const u = new Uint8Array(c.byteLength);
        c.copyTo(u);
        film.t.push(c.timestamp);
        film.key.push(c.type === "key");
        film.from.push(this.size);
        film.long.push(u.length);
        this.size += u.length;
        this.fresh.push(u);
        if (this.fresh.length >= 60) this.put();
      },
      error: () => (this.keeping = false),
    });
    this.enc.configure(setup);
    this.keeping = true;
    const track = this.stream.getVideoTracks()[0];
    if (Processor) {
      const reader = new Processor({ track }).readable.getReader();
      this.reader = reader;
      void (async () => {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) return;
          this.take(value, performance.now());
        }
      })().catch(() => {});
    } else {
      const v = this.video;
      const next = () => {
        if (!this.keeping) return;
        const now = performance.now();
        this.take(
          new VideoFrame(v, { timestamp: Math.round(now * 1000) }),
          now,
        );
        v.requestVideoFrameCallback(next);
      };
      v.requestVideoFrameCallback(next);
    }
  }
  private put() {
    if (this.fresh.length) this.parts.push(new Blob(this.fresh));
    this.fresh = [];
  }
  /** The pictures kept, timed from `t0` on the page's clock. */
  async end(t0: number): Promise<Film | null> {
    this.keeping = false;
    void this.reader?.cancel().catch(() => {});
    this.reader = null;
    const { enc, film } = this;
    this.enc = null;
    if (!enc || !film) return null;
    await enc.flush().catch(() => {});
    if (enc.state !== "closed") enc.close();
    this.put();
    if (!film.t.length) return null;
    const data = new Blob(this.parts);
    this.parts = [];
    return {
      ...film,
      data,
      t: film.t.map((us) => (us / 1000 + this.late - t0) / 1000),
    };
  }
  close() {
    this.keeping = false;
    void this.reader?.cancel().catch(() => {});
    if (this.enc && this.enc.state !== "closed") this.enc.close();
    this.enc = null;
    this.stream.getTracks().forEach((t) => t.stop());
    this.video.srcObject = null;
  }
}
export async function cameras() {
  const all = await navigator.mediaDevices?.enumerateDevices().catch(() => []);
  return (all ?? []).filter((d) => d.kind === "videoinput" && d.deviceId);
}

const idOf = (f: VideoFrame) => Math.round(f.timestamp / 1000);
/** Reads a kept film back, any moment of it, quickest when the moments come in order. */
export class Footage {
  private dec: VideoDecoder | null = null;
  /** The next piece the decoder gets. */
  private fed = 0;
  private flushed = false;
  private bad = false;
  /** The picture that is up, its number, and decoded ones whose turn hasn't come. */
  private pic: VideoFrame | null = null;
  private n = -1;
  private line: VideoFrame[] = [];
  private wake: (() => void) | null = null;
  private room: { from: number; u: Uint8Array } | null = null;
  constructor(readonly film: Film) {}

  private start(i: number) {
    this.drop();
    this.fed = i;
    this.flushed = this.bad = false;
    const { film } = this;
    const dec = new VideoDecoder({
      output: (f) => {
        if (this.dec !== dec) return f.close();
        this.line.push(f);
        this.wake?.();
      },
      error: () => {
        if (this.dec === dec) this.bad = true;
        this.wake?.();
      },
    });
    this.dec = dec;
    dec.configure({
      codec: film.codec,
      codedWidth: film.w,
      codedHeight: film.h,
      description: film.setup as Uint8Array<ArrayBuffer> | undefined,
      optimizeForLatency: true,
    });
  }
  /** Bytes a few megabytes at a time, so a long take never sits in memory whole. */
  private async bytes(i: number) {
    const { from, long, data } = this.film;
    const [a, n] = [from[i], long[i]];
    const have = this.room;
    if (!have || a < have.from || a + n > have.from + have.u.length)
      this.room = {
        from: a,
        u: new Uint8Array(
          await data.slice(a, a + Math.max(n, 4e6)).arrayBuffer(),
        ),
      };
    const { from: base, u } = this.room!;
    return u.subarray(a - base, a - base + n) as Uint8Array<ArrayBuffer>;
  }
  private more = (ms: number) =>
    new Promise<boolean>((ok) => {
      const stop = setTimeout(() => ok(false), ms);
      this.wake = () => {
        clearTimeout(stop);
        this.wake = null;
        ok(true);
      };
    });
  /** The picture that was in front of the lens at a moment. The caller must not close it. */
  async at(sec: number): Promise<VideoFrame | null> {
    const { t, key } = this.film;
    let [lo, hi] = [0, t.length - 1];
    while (lo < hi) {
      const m = (lo + hi + 1) >> 1;
      if (t[m] <= sec) lo = m;
      else hi = m - 1;
    }
    if (this.n === lo && this.pic) return this.pic;
    if (!this.dec || lo < this.n || lo > this.fed + 45) {
      let k = lo;
      while (k > 0 && !key[k]) k--;
      this.start(k);
    }
    const dec = this.dec!;
    // How far ahead the decoder is fed: some hold a few pictures back until more come.
    for (let spare = 1; ;) {
      while (this.line.length && idOf(this.line[0]) <= lo) {
        this.pic?.close();
        this.pic = this.line.shift()!;
        this.n = idOf(this.pic);
      }
      if (this.n === lo || this.bad || this.dec !== dec) return this.pic;
      if (this.fed < t.length && this.fed <= lo + spare) {
        const i = this.fed++;
        const data = await this.bytes(i);
        if (this.dec !== dec) return this.pic;
        dec.decode(
          new EncodedVideoChunk({
            type: key[i] ? "key" : "delta",
            timestamp: i * 1000,
            data,
          }),
        );
      } else if (this.flushed) return this.pic;
      else if (this.fed >= t.length) {
        await dec.flush().catch(() => {});
        this.flushed = true;
      } else if (!(await this.more(120)) && (spare += 3) > 60) return this.pic;
    }
  }
  private drop() {
    this.line.splice(0).forEach((f) => f.close());
    this.pic?.close();
    if (this.dec && this.dec.state !== "closed") this.dec.close();
    [this.pic, this.dec, this.n] = [null, null, -1];
  }
  close() {
    this.drop();
    this.room = null;
  }
}
