import { mp4Config, type Sink } from "@/features/share/motion";
import type { Recipe } from "@/lib/social/recipe";
import { ask, open, store, within } from "./box";

/**
 * Videos that survive the app closing (upgrade 12.1, zzw8:8). Frames are numbered on a fixed clock,
 * so any one can be drawn without those before it. While a video is made on this device, every two
 * finished seconds go into the browser's own storage; a video that was stopped starts again right
 * after the last part it kept. Nothing leaves the device, and a finished or cancelled one is wiped.
 */
export type Stopped = {
  id: string;
  label: string;
  recipe: Recipe;
  pack?: string;
  /** When it was started, and when it last moved. */
  at: number;
  beat: number;
  /** Frames kept, of how many. */
  done: number;
  total: number;
  w?: number;
  h?: number;
  fps?: number;
  /** Times it has been started: a video that keeps closing the app is not started by itself again. */
  tries: number;
  config?: VideoDecoderConfig;
};
type Bit = { d: ArrayBuffer; key: boolean; t: number; u: number };
type Part = { job: string; n: number; bits: Bit[] };

const LOCK = "sswx-social:";
const OLD = 12 * 3_600_000;

const mine = (id: string) =>
  IDBKeyRange.bound([id, 0], [id, Number.MAX_SAFE_INTEGER]);

/** Writes a video down before its first frame, so even a stop in the first second is remembered. */
export async function remember(
  j: Pick<Stopped, "id" | "label" | "recipe" | "pack">,
) {
  await within(async (db) => {
    const was = await ask(
      store(db, "jobs").get(j.id) as IDBRequest<Stopped | undefined>,
    );
    const now = Date.now();
    await ask(
      store(db, "jobs", true).put({
        ...(was ?? { done: 0, total: 0, at: now }),
        ...j,
        beat: now,
        tries: (was?.tries ?? 0) + 1,
      } satisfies Stopped),
    );
  });
}

export const forget = (id: string) =>
  within(async (db) => {
    await ask(store(db, "parts", true).delete(mine(id)));
    await ask(store(db, "jobs", true).delete(id));
  });

/** Videos that were stopped, newest first. One being made right now in another tab isn't one of them. */
export async function stopped(): Promise<Stopped[]> {
  if (typeof indexedDB === "undefined") return [];
  const all = await within((db) =>
    ask(store(db, "jobs").getAll() as IDBRequest<Stopped[]>),
  );
  const held = new Set(
    (await navigator.locks?.query().catch(() => null))?.held?.map(
      (l) => l.name,
    ),
  );
  const now = Date.now();
  const free = all.filter((j) => !held.has(LOCK + j.id));
  await Promise.all(
    free.filter((j) => now - j.beat > OLD).map((j) => forget(j.id)),
  );
  return free
    .filter((j) => now - j.beat <= OLD)
    .sort((a, b) => b.beat - a.beat);
}

/** The phone took its video encoder back: make this video again, from what was kept unless `over`. */
export class Again extends Error {
  constructor(
    message: string,
    readonly over = false,
  ) {
    super(message);
  }
}

const same = (a?: AllowSharedBufferSource, b?: AllowSharedBufferSource) => {
  if (!a || !b) return false;
  const u = (x: AllowSharedBufferSource) =>
    ArrayBuffer.isView(x)
      ? new Uint8Array(x.buffer, x.byteOffset, x.byteLength)
      : new Uint8Array(x);
  const [p, q] = [u(a), u(b)];
  return p.length === q.length && p.every((v, i) => v === q[i]);
};

/** An MP4 writer that keeps each two finished seconds, and starts from what an earlier try kept. */
export async function keptSink(
  id: string,
  w: number,
  h: number,
  fps: number,
  total: number,
): Promise<(Sink & { had: number; abort: () => void }) | null> {
  const config = await mp4Config(w, h, fps);
  if (!config) return null;
  let db: IDBDatabase | null = await open();
  const gop = fps * 2;
  const job = (await ask(
    store(db, "jobs").get(id) as IDBRequest<Stopped | undefined>,
  ))!;
  let parts: Part[] = [];
  if (job?.config && job.w === w && job.h === h && job.fps === fps) {
    const got = await ask(
      store(db, "parts").getAll(mine(id)) as IDBRequest<Part[]>,
    );
    // Whole parts from the start, with none missing.
    parts = got.filter((p, i) => p.n === i && p.bits.length === gop);
    if (job.total !== total || parts.length * gop >= total) parts = [];
  }
  if (!parts.length) await ask(store(db, "parts", true).delete(mine(id)));
  const had = parts.length * gop;
  const was = had ? job.config : undefined;

  const { Muxer, ArrayBufferTarget } = await import("mp4-muxer");
  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    video: { codec: "avc", width: w, height: h },
    fastStart: "in-memory",
  });
  parts.forEach((p, i) =>
    p.bits.forEach((b, k) =>
      muxer.addVideoChunkRaw(
        new Uint8Array(b.d),
        b.key ? "key" : "delta",
        b.t,
        b.u,
        !i && !k && was ? { decoderConfig: { ...was } } : undefined,
      ),
    ),
  );

  let failed: Error | null = null;
  let wake = () => {};
  let known = was;
  let at = parts.length;
  let bits: Bit[] = [];
  parts = [];
  /** One part, and how far the video is, in one write. A full disk only ends the keeping. */
  const save = (b: Bit[]) => {
    if (!db) return;
    try {
      const tx = db.transaction(["jobs", "parts"], "readwrite");
      tx.objectStore("parts").put({ job: id, n: at++, bits: b } satisfies Part);
      tx.objectStore("jobs").put({
        ...job,
        w,
        h,
        fps,
        total,
        config: known,
        done: at * gop,
        beat: Date.now(),
      } satisfies Stopped);
      tx.onabort = tx.onerror = () => (db = null);
    } catch {
      db = null;
    }
  };
  // Held while this video is being made, so another tab doesn't take it for a stopped one.
  let release = () => {};
  void navigator.locks
    ?.request(LOCK + id, () => new Promise<void>((ok) => (release = ok)))
    .catch(() => {});

  const enc = new VideoEncoder({
    output: (chunk, meta) => {
      if (failed) return;
      const c = meta?.decoderConfig;
      if (c && was && !same(c.description, was.description)) {
        // The encoder changed since: its frames would not play after the ones kept.
        failed = new Again("The video starts over.", true);
        return wake();
      }
      if (c) known ??= c;
      const d = new ArrayBuffer(chunk.byteLength);
      chunk.copyTo(d);
      const key = chunk.type === "key";
      if (key && bits.length) {
        if (bits.length === gop) save(bits);
        bits = [];
      }
      const u = chunk.duration ?? 1_000_000 / fps;
      bits.push({ d, key, t: chunk.timestamp, u });
      muxer.addVideoChunkRaw(
        new Uint8Array(d),
        key ? "key" : "delta",
        chunk.timestamp,
        u,
        was ? undefined : meta,
      );
    },
    // Android takes the encoder back from an app that has been away for a while.
    error: () => {
      failed ??= new Again("The video maker was interrupted.");
      wake();
    },
  });
  enc.configure(config);
  const step = 1_000_000 / fps;
  let n = had;
  const close = () => {
    release();
    if (enc.state !== "closed") enc.close();
    db?.close();
    db = null;
  };
  return {
    had,
    add: async (f) => {
      if (failed) throw failed;
      if (enc.state === "closed")
        throw new Again("The video maker was interrupted.");
      const vf = new VideoFrame(f, {
        timestamp: Math.round(n * step),
        duration: Math.round(step),
      });
      enc.encode(vf, { keyFrame: n % gop === 0 });
      vf.close();
      n++;
      if (enc.encodeQueueSize > 6)
        await new Promise<void>((ok) => {
          wake = ok;
          enc.addEventListener("dequeue", () => ok(), { once: true });
        });
      if (failed) throw failed;
    },
    done: async () => {
      await enc.flush().catch(() => {
        failed ??= new Again("The video maker was interrupted.");
      });
      if (failed) throw failed;
      muxer.finalize();
      close();
      return new Blob([target.buffer], { type: "video/mp4" });
    },
    abort: close,
  };
}
