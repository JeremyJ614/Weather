/**
 * Sound the way television wants it (Newsroom 9.2): loudness measured as ITU-R BS.1770 does (the
 * CALM Act's −24 LKFS), a voice evened out and freed of rumble, and peaks held under −2 dBTP.
 * Everything here works on 48 kHz mono.
 */
export const HZ = 48000;
const db = (x: number) => 10 ** (x / 20);

/** Runs a second-order filter over sound, in place. */
function filter(x: Float32Array, [b0, b1, b2, a1, a2]: readonly number[]) {
  let [x1, x2, y1, y2] = [0, 0, 0, 0];
  for (let i = 0; i < x.length; i++) {
    const v = x[i];
    const y = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1;
    x1 = v;
    y2 = y1;
    y1 = y;
    x[i] = y;
  }
  return x;
}
const SHELF = [
  1.53512485958697, -2.69169618940638, 1.19839281085285, -1.69065929318241,
  0.73248077421585,
];
const LOW = [1, -2, 1, -1.99004745483398, 0.99007225036621];
/** A high-pass at `f` hertz: takes out rumble, footsteps and handling. */
function highpass(f: number) {
  const w = (2 * Math.PI * f) / HZ;
  const a = Math.sin(w) / Math.SQRT2;
  const c = Math.cos(w);
  const n = 1 + a;
  return [
    (1 + c) / 2 / n,
    -(1 + c) / n,
    (1 + c) / 2 / n,
    (-2 * c) / n,
    (1 - a) / n,
  ];
}

/** Integrated loudness in LKFS, as it plays from `speakers` channels carrying the same sound. */
export function loudness(pcm: Float32Array, speakers = 2) {
  const x = filter(filter(pcm.slice(), SHELF), LOW);
  const step = HZ / 10;
  const n = Math.floor(x.length / step);
  const tenth = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let sum = 0;
    for (let j = i * step; j < (i + 1) * step; j++) sum += x[j] * x[j];
    tenth[i] = sum / step;
  }
  const blocks: number[] = [];
  for (let i = 0; i + 4 <= n; i++)
    blocks.push(
      ((tenth[i] + tenth[i + 1] + tenth[i + 2] + tenth[i + 3]) / 4) * speakers,
    );
  const of = (p: number) => -0.691 + 10 * Math.log10(p || 1e-12);
  const mean = (l: number[]) => l.reduce((a, b) => a + b, 0) / (l.length || 1);
  const loud = blocks.filter((p) => of(p) > -70);
  if (!loud.length) return -Infinity;
  const gate = of(mean(loud)) - 10;
  return of(mean(loud.filter((p) => of(p) > gate)));
}

/** Evens out a voice: no rumble, hushed room between sentences, quiet and loud words closer. */
export function polish(pcm: Float32Array) {
  const x = filter(filter(pcm.slice(), highpass(85)), highpass(70));
  const now = loudness(x, 1);
  if (!Number.isFinite(now)) return x;
  const gain = db(-20 - now);
  let [env, g] = [0, 1];
  const up = Math.exp(-1 / (0.004 * HZ));
  const down = Math.exp(-1 / (0.12 * HZ));
  const quick = Math.exp(-1 / (0.006 * HZ));
  const slow = Math.exp(-1 / (0.14 * HZ));
  for (let i = 0; i < x.length; i++) {
    const v = x[i] * gain;
    const p = v * v;
    env = p > env ? p + (env - p) * up : p + (env - p) * down;
    const level = 10 * Math.log10(env + 1e-12);
    const cut =
      level > -22
        ? (-22 - level) * 0.55
        : level < -46
          ? Math.max(-11, (level + 46) * 0.7)
          : 0;
    const want = db(cut);
    g = want + (g - want) * (want < g ? quick : slow);
    x[i] = v * g;
  }
  return x;
}

// Four times the samples in between, so a peak between two of them is caught too.
const TAPS = 12;
const between = [1, 2, 3].map((k) =>
  Array.from({ length: TAPS }, (_, i) => {
    const t = i - TAPS / 2 + 1 - k / 4;
    const w = 0.5 + 0.5 * Math.cos((Math.PI * t) / (TAPS / 2));
    return t === 0 ? 1 : (Math.sin(Math.PI * t) / (Math.PI * t)) * w;
  }),
);
/** The highest the sound really gets around each sample, where it is anywhere near the ceiling. */
export function peaks(x: Float32Array, near: number) {
  const out = new Float32Array(x.length);
  for (let i = 0; i < x.length; i++) {
    let m = Math.abs(x[i]);
    if (m > near)
      for (const f of between) {
        let s = 0;
        for (let k = 0; k < TAPS; k++)
          s += f[k] * (x[i + k - TAPS / 2 + 1] ?? 0);
        m = Math.max(m, Math.abs(s));
      }
    out[i] = m;
  }
  return out;
}
/** Holds every peak under `top` by easing down just before it arrives. */
export function hold(x: Float32Array, top: number) {
  const p = peaks(x, top * 0.5);
  const L = Math.round(0.004 * HZ);
  const want = new Float32Array(x.length).fill(1);
  for (let i = 0; i < x.length; i++) if (p[i] > top) want[i] = top / p[i];
  // The lowest gain wanted within reach, then smoothed over the same reach.
  const low = new Float32Array(x.length);
  const line: number[] = [];
  let first = 0;
  for (let i = 0; i < x.length + L; i++) {
    if (i < x.length) {
      while (line.length > first && want[line[line.length - 1]] >= want[i])
        line.pop();
      line.push(i);
    }
    const at = i - L;
    if (at < 0) continue;
    while (line[first] < at - L) first++;
    low[at] = want[line[first]];
  }
  let sum = 0;
  const w = 2 * L + 1;
  const get = (i: number) => low[Math.max(0, Math.min(x.length - 1, i))];
  for (let i = -L; i <= L; i++) sum += get(i);
  const out = new Float32Array(x.length);
  for (let i = 0; i < x.length; i++) {
    out[i] = x[i] * Math.min(sum / w, want[i]);
    sum += get(i + L + 1) - get(i - L);
  }
  return out;
}
/** Sound at the loudness asked for, with its peaks held. */
export function master(pcm: Float32Array, target: number, ceiling: number) {
  let x = pcm;
  for (let turn = 0; turn < 2; turn++) {
    const now = loudness(x);
    if (!Number.isFinite(now)) return x;
    const g = db(Math.min(30, target - now));
    x = hold(
      x.map((v) => v * g),
      db(ceiling),
    );
  }
  return x;
}
