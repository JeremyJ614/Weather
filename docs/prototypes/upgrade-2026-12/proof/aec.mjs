// CCSDS 121.0-B (AEC) decoder: ECMWF's packing (GRIB2 template 5.42), unsigned samples with preprocessing.
export function aec(src, count, bits, block, rsi) {
  const out = new Uint32Array(count), idLen = bits <= 8 ? 3 : bits <= 16 ? 4 : 5, idMax = (1 << idLen) - 1;
  const xmax = 2 ** bits - 1, med = 2 ** (bits - 1);
  let pos = 0;
  const get = (n) => { let v = 0; while (n > 0) { const o = pos & 7, t = Math.min(8 - o, n); v = v * (1 << t) + ((src[pos >> 3] >> (8 - o - t)) & ((1 << t) - 1)); pos += t; n -= t; } return v; };
  const fs = () => { let c = 0; for (;;) { const o = pos & 7, b = (src[pos >> 3] << o) & 255; if (b) { const z = Math.clz32(b) - 24; pos += z + 1; return c + z; } c += 8 - o; pos += 8 - o; } };
  const S = [], M = []; for (let i = 0, k = 0; i <= 12; i++) { const ms = k; for (let j = 0; j <= i; j++, k++) { S[k] = i; M[k] = ms; } }
  const buf = new Uint32Array(block * rsi);
  for (let done = 0; done < count; ) {
    let p = 0, b = 0;
    while (b < rsi && done + p < count) {
      const id = get(idLen), ref = b === 0 ? 1 : 0;
      if (id === 0) {
        const se = get(1); if (ref) buf[p++] = get(bits);
        if (se) { let i = ref; while (i < block) { const m = fs(), d1 = m - M[m]; if (!(i & 1)) { buf[p++] = S[m] - d1; i++; } buf[p++] = d1; i++; } b++; }
        else { let z = fs() + 1; if (z === 5) z = Math.min(rsi - b, 64 - (b % 64)); else if (z > 5) z--; const n = z * block - ref; buf.fill(0, p, p + n); p += n; b += z; }
      } else if (id === idMax) { for (let i = 0; i < block; i++) buf[p++] = get(bits); b++; }
      else { const k = id - 1; if (ref) buf[p++] = get(bits); const n = block - ref; for (let i = 0; i < n; i++) buf[p + i] = fs(); if (k) for (let i = 0; i < n; i++) buf[p + i] = buf[p + i] * 2 ** k + get(k); p += n; b++; }
    }
    let last = buf[0]; const n = Math.min(p, count - done); out[done] = last;
    for (let i = 1; i < n; i++) { const d = buf[i], h = (d >>> 1) + (d & 1), hi = last >= med, room = hi ? xmax - last : last; if (h <= room) last += d & 1 ? -h : d >>> 1; else last = hi ? xmax - d : d; out[done + i] = last; }
    done += n;
  }
  return out;
}
