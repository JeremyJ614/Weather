import { deflateSync, gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { readMrms, validOf } from "@/lib/radar/mrms";

/** A small MRMS file as NOAA packs them: a lat/lon grid, a PNG inside, every row filter in turn. */
function file(
  nx: number,
  ny: number,
  bytes: 1 | 2 | 3,
  at: (x: number, y: number) => number,
  ref: number,
  dec: number,
) {
  const be = (v: number, n: number) => {
    const b = Buffer.alloc(n);
    b.writeUIntBE(v, 0, n);
    return b;
  };
  const w = nx * bytes;
  const plain = Buffer.alloc(w * ny);
  for (let y = 0; y < ny; y++)
    for (let x = 0; x < nx; x++)
      plain.writeUIntBE(at(x, y), y * w + x * bytes, bytes);
  const rows = Buffer.alloc((w + 1) * ny);
  for (let y = 0; y < ny; y++) {
    const f = y % 5;
    rows[y * (w + 1)] = f;
    for (let i = 0; i < w; i++) {
      const v = plain[y * w + i];
      const a = i >= bytes ? plain[y * w + i - bytes] : 0;
      const b = y ? plain[(y - 1) * w + i] : 0;
      const c = y && i >= bytes ? plain[(y - 1) * w + i - bytes] : 0;
      const p = a + b - c;
      const [pa, pb, pc] = [a, b, c].map((q) => Math.abs(p - q));
      const guess = [
        0,
        a,
        b,
        (a + b) >> 1,
        pa <= pb && pa <= pc ? a : pb <= pc ? b : c,
      ][f];
      rows[y * (w + 1) + 1 + i] = (v - guess) & 255;
    }
  }
  const chunk = (t: string, d: Buffer) =>
    Buffer.concat([be(d.length, 4), Buffer.from(t), d, be(0, 4)]);
  const depth = bytes === 2 ? [16, 0] : [8, bytes === 3 ? 2 : 0];
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]),
    chunk(
      "IHDR",
      Buffer.concat([be(nx, 4), be(ny, 4), Buffer.from([...depth, 0, 0, 0])]),
    ),
    chunk("IDAT", deflateSync(rows)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
  const s3 = Buffer.alloc(72);
  s3.writeUInt32BE(nx, 30);
  s3.writeUInt32BE(ny, 34);
  s3.writeUInt32BE(40e6, 46);
  s3.writeUInt32BE(260e6, 50);
  s3.writeUInt32BE(1e4, 63);
  s3.writeUInt32BE(1e4, 67);
  const s5 = Buffer.alloc(21);
  s5.writeUInt16BE(41, 9);
  s5.writeFloatBE(ref, 11);
  s5.writeUInt16BE(dec, 17);
  const secs = [
    [3, s3],
    [5, s5],
    [7, Buffer.concat([Buffer.alloc(5), png])],
  ].map(([n, b]) => {
    (b as Buffer).writeUInt32BE((b as Buffer).length, 0);
    (b as Buffer)[4] = n as number;
    return b as Buffer;
  });
  return gzipSync(
    Buffer.concat([
      Buffer.from("GRIB"),
      Buffer.alloc(12),
      ...secs,
      Buffer.from("7777"),
    ]),
  );
}

describe("reading NOAA's MRMS files", () => {
  const box = [-100, 39.7, -99.6, 40];
  for (const bytes of [1, 2, 3] as const)
    it(`unpacks ${bytes * 8}-bit points through every row filter`, async () => {
      const top = 2 ** (8 * bytes) - 1;
      const at = (x: number, y: number) => (x * 7919 + y * 104729) % top;
      const g = await readMrms(file(60, 45, bytes, at, -10, 1), {
        box,
        cols: 60,
      });
      expect(g.grid).toMatchObject({ kind: "latlon", lat1: 40, lon1: -100 });
      const w = (g.grid as { ni: number }).ni;
      for (const [x, y] of [
        [0, 0],
        [13, 7],
        [40, 29],
        [w - 1, 20],
      ])
        expect(g.values[y * w + x]).toBeCloseTo((-10 + at(x, y)) / 10, 1);
    });
  it("keeps the strongest point where several share a dot, and marks nothing as nothing", async () => {
    // -999 where there's no radar, one strong point at (9, 9).
    const f = file(
      60,
      45,
      2,
      (x, y) => (x === 9 && y === 9 ? 1049 : 0),
      -999,
      0,
    );
    const want = { box, cols: 15, none: 0 };
    const g = await readMrms(f, want);
    expect((g.grid as { di: number }).di).toBeCloseTo(0.03);
    expect([...g.values].filter((v) => v === v)).toEqual([50]);
    const z = await readMrms(f, { ...want, fill: 0 });
    expect(Math.min(...z.values)).toBe(0);
  });
  it("says when a file was cut short", async () => {
    await expect(
      readMrms(file(60, 45, 1, () => 1, 0, 0).subarray(0, 60), {
        box,
        cols: 60,
      }),
    ).rejects.toThrow();
  });
  it("reads a file's own time from its name", () => {
    expect(validOf("CONUS/X/20261224/MRMS_X_20261224-181040.grib2.gz")).toBe(
      "2026-12-24T18:10:40Z",
    );
  });
});
