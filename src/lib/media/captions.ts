/**
 * Captions for a finished show (Newsroom 9.2): the script cut into pieces the size television
 * allows (two lines of 32 letters), each timed to the voice, not to the clock.
 */
export type Cue = { from: number; to: number; text: string };
const WIDE = 32;

/** Two lines as even as they can be, or one. */
export function lines(s: string) {
  if (s.length <= WIDE) return s;
  const words = s.split(" ");
  let best = "";
  let gap = Infinity;
  for (let i = 1; i < words.length; i++) {
    const a = words.slice(0, i).join(" ");
    const b = words.slice(i).join(" ");
    const d =
      Math.abs(a.length - b.length) +
      (Math.max(a.length, b.length) > WIDE ? 1000 : 0);
    if (d < gap) [best, gap] = [`${a}\n${b}`, d];
  }
  return best || s;
}
const fits = (s: string) =>
  s.length <= WIDE ||
  lines(s)
    .split("\n")
    .every((l) => l.length <= WIDE);
/** A script in caption-sized pieces, breaking at the end of a sentence or a phrase when it can. */
export function pieces(script: string) {
  const out: string[] = [];
  // A sentence ends where a new one starts, so "7 p.m." stays whole.
  const said = script
    .replace(/\s+/g, " ")
    .trim()
    .replace(/([.!?]["']?) (?=[A-Z0-9"'])/g, "$1\n")
    .split("\n");
  for (const one of said) {
    const words = one.trim().split(" ").filter(Boolean);
    let now: string[] = [];
    for (const w of words) {
      if (now.length && !fits([...now, w].join(" "))) {
        // Give back everything after the last comma if that leaves a decent piece.
        const at = now.findLastIndex((x) => /[,;:]$/.test(x));
        const keep =
          at >= 0 && now.slice(0, at + 1).join(" ").length >= 20
            ? at + 1
            : now.length;
        out.push(now.slice(0, keep).join(" "));
        now = now.slice(keep);
      }
      now.push(w);
    }
    if (now.length) out.push(now.join(" "));
  }
  return out;
}

/** When somebody is talking: one answer for each 20 ms of sound. */
export function voiced(pcm: Float32Array, hz = 48000) {
  const step = hz / 50;
  const n = Math.floor(pcm.length / step);
  const loud = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let j = i * step; j < (i + 1) * step; j++) s += pcm[j] * pcm[j];
    loud[i] = Math.sqrt(s / step);
  }
  const sorted = loud.slice().sort();
  const floor = sorted[Math.floor(n * 0.1)] || 0;
  const top = sorted[Math.floor(n * 0.95)] || 0;
  const bar = Math.max(0.002, Math.min(floor * 3, top * 0.3), top * 0.06);
  return Array.from(loud, (v) => v > bar);
}

/** Captions for every board: its words, where it runs, and (with a voice) when it was spoken. */
export function cuesOf(
  parts: { words: string; a: number; b: number }[],
  talk?: boolean[],
): Cue[] {
  const cues: Cue[] = [];
  for (const { words, a, b } of parts) {
    const list = pieces(words);
    if (!list.length) continue;
    const all = list.reduce((n, p) => n + p.length + 6, 0);
    // How far along the words are, as time actually spent talking.
    const from = Math.floor(a * 50);
    const spoken: number[] = [];
    if (talk)
      for (let i = from; i < Math.min(talk.length, b * 50); i++)
        if (talk[i]) spoken.push(i);
    const at = (k: number) =>
      spoken.length > 25
        ? spoken[
            Math.min(spoken.length - 1, Math.floor(k * (spoken.length - 1)))
          ] / 50
        : a + 0.25 + k * Math.max(0.5, b - a - 0.7);
    let done = 0;
    for (const p of list) {
      const start = at(done / all);
      done += p.length + 6;
      cues.push({
        from: start,
        to: Math.min(b, at(done / all) + 0.12),
        text: lines(p),
      });
    }
  }
  // Never two at once, and none too short to read.
  cues.forEach((c, i) => {
    const next = cues[i + 1]?.from ?? Infinity;
    c.to = Math.min(next - 0.04, Math.max(c.to, c.from + 1));
  });
  return cues.filter((c) => c.to - c.from > 0.2);
}
const stamp = (t: number) => {
  const ms = Math.max(0, Math.round(t * 1000));
  const p = (v: number, n = 2) => String(v).padStart(n, "0");
  return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)},${p(ms % 1000, 3)}`;
};
export const srt = (cues: Cue[]) =>
  cues
    .map(
      (c, i) =>
        `${i + 1}\r\n${stamp(c.from)} --> ${stamp(c.to)}\r\n${c.text.replace("\n", "\r\n")}\r\n`,
    )
    .join("\r\n");
