/** Small files made on the phone (Newsroom 9.2): one .zip of everything, and plain .wav sound. */
const TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});
async function crc(b: Blob) {
  let c = 0xffffffff;
  for (let at = 0; at < b.size; at += 4 << 20) {
    const u = new Uint8Array(await b.slice(at, at + (4 << 20)).arrayBuffer());
    for (let i = 0; i < u.length; i++) c = TABLE[(c ^ u[i]) & 255] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}
const bytes = (...v: [size: 2 | 4, value: number][]) => {
  const out = new Uint8Array(v.reduce((n, [s]) => n + s, 0));
  const d = new DataView(out.buffer);
  let at = 0;
  for (const [s, x] of v) {
    if (s === 2) d.setUint16(at, x, true);
    else d.setUint32(at, x, true);
    at += s;
  }
  return out;
};
/** Everything in one file. Video doesn't get smaller, so nothing is squeezed. */
export async function zip(files: File[], when = new Date()) {
  const time =
    (when.getHours() << 11) |
    (when.getMinutes() << 5) |
    (when.getSeconds() >> 1);
  const date =
    ((when.getFullYear() - 1980) << 9) |
    ((when.getMonth() + 1) << 5) |
    when.getDate();
  const parts: BlobPart[] = [];
  const index: BlobPart[] = [];
  let at = 0;
  let long = 0;
  for (const f of files) {
    const name = new TextEncoder().encode(f.name);
    const sum = await crc(f);
    const about = [
      [2, 20],
      [2, 0x800],
      [2, 0],
      [2, time],
      [2, date],
      [4, sum],
      [4, f.size],
      [4, f.size],
      [2, name.length],
      [2, 0],
    ] as [2 | 4, number][];
    const head = bytes([4, 0x04034b50], ...about);
    parts.push(head, name, f);
    const line = bytes(
      [4, 0x02014b50],
      [2, 20],
      ...about,
      [2, 0],
      [2, 0],
      [2, 0],
      [4, 0],
      [4, at],
    );
    index.push(line, name);
    long += line.length + name.length;
    at += head.length + name.length + f.size;
  }
  const end = bytes(
    [4, 0x06054b50],
    [2, 0],
    [2, 0],
    [2, files.length],
    [2, files.length],
    [4, long],
    [4, at],
    [2, 0],
  );
  return new Blob([...parts, ...index, end], { type: "application/zip" });
}
/** 16-bit samples, the same sound on every channel. */
export function samples16(x: Float32Array, channels = 2) {
  const out = new Int16Array(x.length * channels);
  for (let i = 0; i < x.length; i++) {
    const v = Math.max(-1, Math.min(1, x[i])) * 32767;
    for (let c = 0; c < channels; c++) out[i * channels + c] = v;
  }
  return out;
}
export function wav(x: Float32Array, hz = 48000, channels = 2) {
  const body = samples16(x, channels);
  const head = bytes(
    [4, 0x46464952],
    [4, 36 + body.byteLength],
    [4, 0x45564157],
    [4, 0x20746d66],
    [4, 16],
    [2, 1],
    [2, channels],
    [4, hz],
    [4, hz * channels * 2],
    [2, channels * 2],
    [2, 16],
    [4, 0x61746164],
    [4, body.byteLength],
  );
  return new Blob([head, body], { type: "audio/wav" });
}
