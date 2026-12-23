import fs from "node:fs"; import { aec } from "./aec.mjs";
for (const f of process.argv.slice(2)) { const b = fs.readFileSync(f); let o = 16, s5, s7, s3;
  while (b.toString("latin1", o, o + 4) !== "7777") { const n = b.readUInt32BE(o), s = b[o + 4], q = b.subarray(o, o + n); if (s === 3) s3 = q; if (s === 5) s5 = q; if (s === 7) s7 = q; o += n; }
  const N = s5.readUInt32BE(5), R = s5.readFloatBE(11), e = s5.readUInt16BE(15), E = e & 0x8000 ? -(e & 0x7fff) : e, bits = s5[19];
  const t = performance.now(), v = aec(s7.subarray(5), N, bits, s5[22], s5.readUInt16BE(23)), ms = performance.now() - t;
  const out = new Float32Array(N); for (let i = 0; i < N; i++) out[i] = R + v[i] * 2 ** E;
  fs.writeFileSync(f.replace(".grib2", ".raw"), Buffer.from(out.buffer)); console.log(f, N, ms.toFixed(0) + "ms"); }
