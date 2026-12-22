/**
 * The cloud texture the 3D storms are carved with (W16): 48 cubed, baked once. Red is billows
 * (cells swelling outward, the cauliflower of a growing storm), green soft noise, blue small
 * billows. Every layer wraps, so it repeats without a seam.
 */
export const PUFF = 48;

function seeded(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}

/** 1 in the middle of a cell, falling off to 0 between cells. */
function cells(size: number, freq: number, seed: number) {
  const rand = seeded(seed);
  const pts = new Float32Array(freq ** 3 * 3).map(() => rand());
  const out = new Float32Array(size ** 3);
  let o = 0;
  for (let z = 0; z < size; z++)
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const fx = (x / size) * freq;
        const fy = (y / size) * freq;
        const fz = (z / size) * freq;
        const cx = Math.floor(fx);
        const cy = Math.floor(fy);
        const cz = Math.floor(fz);
        let best = 9;
        for (let k = -1; k <= 1; k++)
          for (let j = -1; j <= 1; j++)
            for (let i = -1; i <= 1; i++) {
              const a = (cx + i + freq) % freq;
              const b = (cy + j + freq) % freq;
              const c = (cz + k + freq) % freq;
              const q = (a + freq * (b + freq * c)) * 3;
              const dx = cx + i + pts[q] - fx;
              const dy = cy + j + pts[q + 1] - fy;
              const dz = cz + k + pts[q + 2] - fz;
              const d = dx * dx + dy * dy + dz * dz;
              if (d < best) best = d;
            }
        out[o++] = Math.max(0, 1 - Math.sqrt(best));
      }
  return out;
}

export function buildPuffs(): Uint8Array {
  const a = cells(PUFF, 3, 11);
  const b = cells(PUFF, 6, 23);
  const c = cells(PUFF, 11, 37);
  const s = cells(PUFF, 4, 71);
  const out = new Uint8Array(PUFF ** 3 * 4);
  for (let i = 0; i < a.length; i++) {
    out[i * 4] = 255 * Math.min(1, a[i] * 0.62 + b[i] * 0.27 + c[i] * 0.14);
    out[i * 4 + 1] = 255 * Math.min(1, s[i] * 0.7 + b[i] * 0.3);
    out[i * 4 + 2] = 255 * c[i];
    out[i * 4 + 3] = 255;
  }
  return out;
}
