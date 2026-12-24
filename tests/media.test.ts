import { describe, expect, it } from "vitest";
import { cuesOf, lines, pieces, srt, voiced } from "@/lib/media/captions";
import { loudness, master } from "@/lib/media/loud";
import { Movie } from "@/lib/media/movie";
import { wav, zip } from "@/lib/media/pack";

const tone = (hz: number, amp: number, secs: number) =>
  Float32Array.from(
    { length: 48000 * secs },
    (_, i) => amp * Math.sin((2 * Math.PI * hz * i) / 48000),
  );
const loudest = (x: Float32Array) =>
  x.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
const bytes = async (b: Blob) =>
  new Uint8Array(
    await new Promise<ArrayBuffer>((ok) => {
      const r = new FileReader();
      r.onload = () => ok(r.result as ArrayBuffer);
      r.readAsArrayBuffer(b);
    }),
  );
/** Every box in a movie by its path, with where it starts and how long it is. */
function boxes(
  u: Uint8Array,
  from = 0,
  to = u.length,
  path = "",
): Record<string, [number, number]> {
  const v = new DataView(u.buffer, u.byteOffset);
  const out: Record<string, [number, number]> = {};
  for (let at = from; at + 8 <= to;) {
    const n = v.getUint32(at);
    const id = String.fromCharCode(...u.subarray(at + 4, at + 8));
    const key = path ? `${path}.${id}` : id;
    out[out[key] ? `${key}2` : key] = [at, n];
    if (["moov", "trak", "mdia", "minf", "stbl"].includes(id))
      for (const [k, w] of Object.entries(boxes(u, at + 8, at + n, key)))
        out[out[k] ? `${k}2` : k] = w;
    if (n < 8) break;
    at += n;
  }
  return out;
}

describe("a finished show's sound", () => {
  it("measures loudness the way a station's meter does", () => {
    // The meter's own reference: this tone reads 23 below full scale.
    expect(loudness(tone(997, 0.1, 5), 1)).toBeCloseTo(-23, 0);
  });
  it("lands on the target and never over the ceiling", () => {
    const quiet = master(tone(400, 0.02, 6), -24, -2);
    expect(loudness(quiet)).toBeCloseTo(-24, 0);
    const spiky = tone(300, 0.05, 6).map((v, i) =>
      i % 24000 < 40 ? v * 18 : v,
    );
    expect(loudest(master(spiky, -14, -1))).toBeLessThan(
      10 ** (-1 / 20) + 0.001,
    );
  });
  it("leaves silence silent", () => {
    expect(loudest(master(new Float32Array(48000), -24, -2))).toBe(0);
  });
});

describe("captions", () => {
  it("keeps times and initials whole", () => {
    expect(
      pieces("The watch runs until 7 p.m. tonight. Lows near 30.").join("|"),
    ).toBe("The watch runs until 7 p.m. tonight.|Lows near 30.");
  });
  it("never runs past two lines of 32", () => {
    const long =
      "Showers and storms move in from the west this afternoon, and a few of them could bring gusty wind and small hail before they move out by the evening.";
    for (const p of pieces(long)) {
      const l = lines(p).split("\n");
      expect(l.length).toBeLessThan(3);
      for (const one of l) expect(one.length).toBeLessThan(33);
    }
  });
  it("puts each board's words inside its own time, in order", () => {
    const cues = cuesOf([
      { words: "One two three. Four five six.", a: 0, b: 6 },
      { words: "Seven eight nine.", a: 6, b: 10 },
    ]);
    expect(cues.at(-1)!.from).toBeGreaterThanOrEqual(6);
    for (const [i, c] of cues.entries()) {
      expect(c.to).toBeGreaterThan(c.from);
      if (i) expect(c.from).toBeGreaterThanOrEqual(cues[i - 1].to - 0.001);
    }
    expect(srt(cues)).toMatch(/^1\r?\n00:00:00,\d{3} --> 00:00:0\d,\d{3}/);
  });
  it("hears where somebody is talking", () => {
    const x = new Float32Array(48000 * 3);
    x.set(tone(200, 0.3, 1), 48000);
    const v = voiced(x);
    const at = (s: number) => v[Math.floor((s / 3) * v.length)];
    expect([at(0.4), at(1.5), at(2.7)]).toEqual([false, true, false]);
  });
});

describe("the files", () => {
  const pic = {
    w: 1920,
    h: 1080,
    rate: [30000, 1001] as [number, number],
    setup: Uint8Array.of(1, 100, 0, 40),
  };
  it("writes a steady movie with its index at the front", async () => {
    const m = new Movie("mp4", pic, {
      kind: "aac",
      hz: 48000,
      channels: 2,
      setup: Uint8Array.of(0x11, 0x90),
    });
    for (let i = 0; i < 60; i++) {
      if (i % 30 === 0)
        for (let k = 0; k < 47; k++) m.sound(new Uint8Array(300).fill(k));
      m.picture(new Uint8Array(1000 + i), i % 30 === 0);
    }
    const u = await bytes(m.finish());
    const b = boxes(u);
    expect(Object.keys(b).slice(0, 2)).toEqual(["ftyp", "moov"]);
    expect(b.mdat[0]).toBeGreaterThan(b.moov[0]);
    // Every piece is where the index says it is.
    const v = new DataView(u.buffer);
    const [stco] =
      b["moov.trak.mdia.minf.stbl.stco"] ?? b["moov.trak.mdia.minf.stbl.co64"];
    expect(v.getUint32(stco + 12)).toBeGreaterThan(0);
    const [stsz] = b["moov.trak.mdia.minf.stbl.stsz"];
    expect(v.getUint32(stsz + 16)).toBe(60);
    expect(v.getUint32(stsz + 20 + 59 * 4)).toBe(1059);
    expect(b.mdat[0] + b.mdat[1]).toBe(u.length);
  });
  it("packs a zip whose parts can be found again", async () => {
    const u = await bytes(
      await zip([
        new File(["hello"], "a.txt"),
        new File([new Uint8Array(3000)], "b.png"),
      ]),
    );
    const v = new DataView(u.buffer);
    expect(v.getUint32(0, true)).toBe(0x04034b50);
    const end = u.length - 22;
    expect(v.getUint32(end, true)).toBe(0x06054b50);
    expect(v.getUint16(end + 10, true)).toBe(2);
    expect(v.getUint32(v.getUint32(end + 16, true), true)).toBe(0x02014b50);
  });
  it("writes a plain wave file", async () => {
    const u = await bytes(wav(tone(100, 0.5, 1)));
    const v = new DataView(u.buffer);
    expect(String.fromCharCode(...u.subarray(0, 4))).toBe("RIFF");
    expect(v.getUint32(24, true)).toBe(48000);
    expect(v.getUint32(40, true)).toBe(u.length - 44);
  });
});
