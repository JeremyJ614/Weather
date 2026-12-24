/**
 * Unpacks CCSDS 121.0-B data (libaec's format), the lossless packing ECMWF publishes the Euro in
 * (GRIB2 template 5.42; upgrade 6.2). Samples come in blocks; each block names the way it was
 * coded: all zeros, pairs, a unary part with `k` plain bits after it, or plain. The first block of
 * every `rsi` starts from a whole sample and the rest are differences from the one before, folded
 * so small steps up and down are small numbers.
 */
export function aecDecode(
  src: Uint8Array,
  start: number,
  count: number,
  bits: number,
  block: number,
  rsi: number,
  /** False when the samples were packed as they are (no differences). */
  pre = true,
) {
  const out = new Float64Array(count);
  const idBits = bits <= 8 ? 3 : bits <= 16 ? 4 : 5;
  const plain = (1 << idBits) - 1;
  const top = 2 ** bits - 1;
  const mid = 2 ** (bits - 1);
  // The next bytes, held in one 32-bit number: its low `held` bits are still to be read.
  let at = start;
  let acc = 0;
  let held = 0;
  const short = (k: number) => {
    while (held < k) {
      acc = (acc << 8) | src[at++];
      held += 8;
    }
    held -= k;
    return (acc >>> held) & ((1 << k) - 1);
  };
  const get = (k: number) =>
    k <= 24 ? short(k) : short(k - 16) * 65536 + short(16);
  /** Zeros before the next 1. */
  const unary = () => {
    let c = 0;
    for (;;) {
      if (held) {
        const w = acc << (32 - held);
        if (w) {
          const z = Math.clz32(w);
          held -= z + 1;
          return c + z;
        }
        c += held;
        held = 0;
      }
      if (at >= src.length) throw new Error("Packed data ends early");
      acc = src[at++];
      held = 8;
    }
  };
  const buf = new Float64Array(block * rsi);
  for (let done = 0; done < count;) {
    let p = 0;
    let b = 0;
    while (b < rsi && done + p < count) {
      const id = short(idBits);
      const first = pre && b === 0 ? 1 : 0;
      if (id === 0) {
        const pairs = short(1);
        if (first) buf[p++] = get(bits);
        if (pairs) {
          for (let i = first; i < block; i++) {
            // One number holds two samples: the row of the triangle is their sum.
            const m = unary();
            const row = Math.floor((Math.sqrt(8 * m + 1) - 1) / 2);
            const second = m - (row * (row + 1)) / 2;
            if (!(i & 1)) {
              buf[p++] = row - second;
              i++;
            }
            buf[p++] = second;
          }
          b++;
        } else {
          let run = unary() + 1;
          if (run === 5) run = Math.min(rsi - b, 64 - (b % 64));
          else if (run > 5) run--;
          const n = run * block - first;
          buf.fill(0, p, p + n);
          p += n;
          b += run;
        }
        continue;
      }
      if (id === plain) {
        for (let i = 0; i < block; i++) buf[p++] = get(bits);
      } else {
        if (first) buf[p++] = get(bits);
        const n = block - first;
        for (let i = 0; i < n; i++) buf[p + i] = unary();
        const k = id - 1;
        if (k) {
          const up = 2 ** k;
          for (let i = 0; i < n; i++) buf[p + i] = buf[p + i] * up + get(k);
        }
        p += n;
      }
      b++;
    }
    const n = Math.min(p, count - done);
    if (!pre) out.set(buf.subarray(0, n), done);
    else {
      let last = buf[0];
      out[done] = last;
      for (let i = 1; i < n; i++) {
        const d = buf[i];
        const odd = d % 2;
        const half = (d + odd) / 2;
        const high = last >= mid;
        const room = high ? top - last : last;
        last = half <= room ? last + (odd ? -half : half) : high ? top - d : d;
        out[done + i] = last;
      }
    }
    done += n;
  }
  return out;
}
