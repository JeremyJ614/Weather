import type { Layout, Mark } from "@/lib/newsroom/show";
import type { Opts } from "../boards";
import type { Scene } from "../engine";
import type { Film } from "./cam";

/**
 * A performance (Newsroom 9.2). The raw sound and pictures are kept whole; `clips` says which
 * stretches of them are the show, so doing one board again is only a new stretch.
 */
export type Clip = {
  key: string;
  board: string;
  opt: Opts;
  words: string;
  /** Seconds into the raw recording. */
  a: number;
  b: number;
  marks?: Mark[];
  cam?: Layout;
};
export type Voice = {
  /** 16-bit mono samples, 48,000 a second. */
  pcm: Blob;
  /** Where the raw recording's zero falls in the sound, in seconds. */
  lead: number;
};
export type Take = {
  made: number;
  /** "Hendersonville, NC" */
  place: string;
  clips: Clip[];
  voice: Voice | null;
  film?: Film | null;
};
export const longOf = (t: Pick<Take, "clips">) =>
  t.clips.reduce((n, c) => n + c.b - c.a, 0);
/** The boards as the engine plays them, each as long as it really ran. */
export const scenesOf = (t: Pick<Take, "clips">, hold = 0): Scene[] =>
  t.clips.map((c, i) => ({
    key: `${c.key}-${i}`,
    board: c.board,
    opt: c.opt,
    marks: c.marks,
    cam: c.cam,
    secs: c.b - c.a + (i === t.clips.length - 1 ? hold : 0),
  }));
/** A take nobody spoke: the show exactly as it is timed. */
export function silent(
  place: string,
  list: (Scene & { words: string })[],
): Take {
  let at = 0;
  return {
    made: Date.now(),
    place,
    voice: null,
    clips: list.map(({ key, board, opt, words, secs, marks }) => ({
      key,
      board,
      opt,
      words,
      marks,
      a: at,
      b: (at += secs),
    })),
  };
}
/** The moment of the raw recording a moment of the show comes from. */
export function rawAt(t: Pick<Take, "clips">, T: number) {
  let from = 0;
  for (const [i, c] of t.clips.entries()) {
    const long = c.b - c.a;
    if (T < from + long || i === t.clips.length - 1) return c.a + T - from;
    from += long;
  }
  return 0;
}
/** The show's sound in one piece: every kept stretch joined, with a breath's fade at each seam. */
export async function voiceOf(t: Take, hold = 0, shift = 0, hz = 48000) {
  const n = Math.round((longOf(t) + hold) * hz);
  const out = new Float32Array(n);
  if (!t.voice) return out;
  const raw = new Int16Array(await t.voice.pcm.arrayBuffer());
  const fade = Math.round(0.012 * hz);
  let at = 0;
  t.clips.forEach((c, i) => {
    const last = i === t.clips.length - 1;
    const from = Math.round((c.a + t.voice!.lead - shift) * hz);
    const long = Math.round((c.b - c.a) * hz);
    const next = t.clips[i + 1];
    const joined = next && Math.abs(next.a - c.b) < 0.02;
    const prev = t.clips[i - 1];
    const joins = prev && Math.abs(c.a - prev.b) < 0.02;
    for (let k = 0; k < long && at + k < n; k++) {
      let v = (raw[from + k] ?? 0) / 32768;
      if (!joins && k < fade) v *= k / fade;
      if (!joined && !last && long - k < fade) v *= (long - k) / fade;
      out[at + k] = v;
    }
    at += long;
  });
  return out;
}

/* ---------- the last take, kept on this device so a closed tab loses nothing */
const box = () =>
  new Promise<IDBDatabase>((ok, no) => {
    const r = indexedDB.open("sswx-newsroom-takes", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("takes");
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });
async function run<T>(
  mode: IDBTransactionMode,
  work: (s: IDBObjectStore) => IDBRequest<T>,
) {
  const db = await box();
  try {
    return await new Promise<T>((ok, no) => {
      const q = work(db.transaction("takes", mode).objectStore("takes"));
      q.onsuccess = () => ok(q.result);
      q.onerror = () => no(q.error);
    });
  } finally {
    db.close();
  }
}
export async function keepTake(t: Take) {
  await run("readwrite", (s) => s.put(t, "last"));
  await keepClips(t);
}
/** Only what was changed since: the sound and pictures are big and stay as they are. */
export const keepClips = (t: Take) =>
  run("readwrite", (s) => s.put({ made: t.made, clips: t.clips }, "clips"));
export async function lastTake() {
  const t = await run<Take | undefined>("readonly", (s) => s.get("last"));
  const c = await run<Pick<Take, "made" | "clips"> | undefined>(
    "readonly",
    (s) => s.get("clips"),
  );
  return t && c?.made === t.made ? { ...t, clips: c.clips } : t;
}
export const dropTake = () => run("readwrite", (s) => s.clear());
