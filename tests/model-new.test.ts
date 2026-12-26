import { describe, expect, it } from "vitest";
import { aecDecode } from "@/lib/models/aec";
import { COMBINE, paintIndex, readIndex } from "@/lib/models/core";
import { NONE } from "@/lib/models/grib2";
import { ECMWF } from "@/lib/models/ecmwf";
import { GFS, HRRR, REFS } from "@/lib/models/params";
import { RRFS, SHARED } from "@/lib/models/rrfs";
import { SCALES } from "@/lib/models/scales";
import { fill, indexUrl } from "@/lib/models/tpl";
import { fileFor, hourTag, hoursFor } from "@/features/models/runs";

/** Packs samples the way ECMWF's files are packed, each block in the coding named for it. */
function pack(
  v: number[],
  bits: number,
  block: number,
  rsi: number,
  how: (b: number) => "plain" | "split" | "pairs",
) {
  const top = 2 ** bits - 1;
  let out = "";
  const put = (x: number, n: number) =>
    (out += Math.floor(x).toString(2).padStart(n, "0").slice(-n));
  const zeros = (n: number) => (out += `${"0".repeat(n)}1`);
  for (let s = 0; s < v.length; s += block * rsi) {
    const part = v.slice(s, s + block * rsi);
    const d = part.map((x, i) => {
      if (!i) return x;
      const last = part[i - 1];
      const room = Math.min(last, top - last);
      const by = x - last;
      if (Math.abs(by) > room) return room + Math.abs(by);
      return by >= 0 ? 2 * by : -2 * by - 1;
    });
    for (let b = 0; b * block < d.length;) {
      const at = d.slice(b * block, (b + 1) * block);
      const rest = b ? at : at.slice(1);
      if (rest.every((x) => !x)) {
        // A run of blocks with nothing in them.
        let run = 1;
        while (
          run < 4 &&
          (b + run) * block < d.length &&
          d.slice((b + run) * block, (b + run + 1) * block).every((x) => !x)
        )
          run++;
        put(0, 4);
        put(0, 1);
        if (!b) put(at[0], bits);
        zeros(run - 1);
        b += run;
        continue;
      }
      const kind = how(b);
      if (kind === "plain") {
        put(15, 4);
        at.forEach((x) => put(x, bits));
      } else if (kind === "split") {
        const k = 3;
        put(k + 1, 4);
        if (!b) put(at[0], bits);
        rest.forEach((x) => zeros(Math.floor(x / 2 ** k)));
        rest.forEach((x) => put(x % 2 ** k, k));
      } else {
        put(0, 4);
        put(1, 1);
        if (!b) put(at[0], bits);
        for (let i = 0; i < at.length; i += 2) {
          const a = !b && !i ? 0 : at[i];
          const c = at[i + 1];
          zeros(((a + c) * (a + c + 1)) / 2 + c);
        }
      }
      b++;
    }
  }
  const bytes = out.match(/.{1,8}/g)!.map((x) => parseInt(x.padEnd(8, "0"), 2));
  return Uint8Array.from([9, 9, ...bytes]);
}

describe("the Euro's files", () => {
  it("unpack to the exact numbers that went in, however each block was coded", () => {
    const v = Array.from({ length: 8 * 4 * 3 }, (_, i) =>
      i >= 40 && i < 64
        ? 700
        : i > 80
          ? 700 + (i % 3)
          : Math.round(700 + 300 * Math.sin(i / 3)),
    );
    v[5] = 0;
    v[6] = 1023;
    for (const how of [
      () => "plain" as const,
      () => "split" as const,
      (b: number) => (b % 2 ? ("split" as const) : ("plain" as const)),
    ])
      expect([
        ...aecDecode(pack(v, 10, 8, 4, how), 2, v.length, 10, 8, 4),
      ]).toEqual(v);
    const small = v.map((_, i) => 5 + ((i * 7) % 3));
    expect([
      ...aecDecode(
        pack(small, 10, 8, 4, () => "pairs"),
        2,
        small.length,
        10,
        8,
        4,
      ),
    ]).toEqual(small);
  });

  it("list their records in ECMWF's own index", () => {
    const url = fill(
      "https://x/{d}/{h}z/{d}{h}0000-{f}h-oper-fc.grib2",
      "20261224",
      "00",
      6,
    );
    expect(indexUrl(url)).toBe(
      "https://x/20261224/00z/20261224000000-6h-oper-fc.index",
    );
    const [a, b] = readIndex(
      url,
      `{"param":"2t","levtype":"sfc","_offset":10,"_length":5}\n{"param":"t","levtype":"pl","levelist":"850","_offset":15,"_length":7}\n`,
    );
    expect(a).toEqual({ l: ":2t:sfc:", a: 10, b: 14 });
    expect(b).toEqual({ l: ":t:850:", a: 15, b: 21 });
  });
});

describe("hours and files", () => {
  const run = {
    tpl: "https://n/{d}/{h}/f{f3}",
    hours: [0, 1, 2, 3],
    short: { cycles: [3], hours: [0, 1] },
    fine: { hours: [0, 0.25, 0.5, 0.75, 1], tpl: "https://n/{d}/{h}/s{f3}" },
  };
  it("gives a run between main runs its own shorter list", () => {
    expect(hoursFor(run, "2026122400", {})).toEqual([0, 1, 2, 3]);
    expect(hoursFor(run, "2026122403", {})).toEqual([0, 1]);
    expect(hoursFor(run, "2026122400", {}, true)).toEqual([0, 1, 2, 3]);
    expect(hoursFor(run, "2026122400", { fine: true }, true)).toHaveLength(5);
  });
  it("reads a step between hours from the hour it leads up to", () => {
    expect(fileFor(run, "2026122400", {}, 1.25).url).toBe(
      "https://n/20261224/00/s002",
    );
    expect(fileFor(run, "2026122400", {}, 2).url).toBe(
      "https://n/20261224/00/f002",
    );
    expect(hourTag(3)).toBe("F003");
    expect(hourTag(3.25)).toBe("F003:15");
  });
});

describe("the new maps", () => {
  const one = (...v: number[]) => v.map((x) => Float32Array.of(x));
  it("score storms the way SPC does", () => {
    expect(COMBINE.scp(one(3000, 300, 25, 0), 0)).toBeCloseTo(18, 5);
    expect(COMBINE.scp(one(3000, 300, 8, 0), 0)).toBe(0);
    // T850 20 °C with a 15 °C dew point, T700 8 with 2, T500 -12: a K-Index of 41.
    const rh = (t: number, d: number) =>
      100 * Math.exp((17.625 * d) / (243.04 + d) - (17.625 * t) / (243.04 + t));
    expect(
      COMBINE.kindex(one(293.15, rh(20, 15), 281.15, rh(8, 2), 261.15), 0),
    ).toBeCloseTo(41, 1);
    // 95 °F and a 75 °F dew point feels like about 106.
    expect(COMBINE.feels(one(308.15, 297.04, 1, 1), 0)).toBeGreaterThan(103);
    expect(COMBINE.feels(one(308.15, 297.04, 1, 1), 0)).toBeLessThan(109);
  });

  it("have a color for every level, and one place each in the picker", () => {
    for (const list of [HRRR, GFS, REFS, RRFS, ECMWF]) {
      expect(new Set(list.map((p) => p.key)).size).toBe(list.length);
      for (const p of list) {
        expect(p.group, p.key).toBeTruthy();
        for (const m of p.cmaps ?? [p.cmap]) expect(SCALES[m], m).toBeTruthy();
        for (let i = 1; i < p.levels.length; i++)
          expect(p.levels[i], p.key).toBeGreaterThan(p.levels[i - 1]);
      }
    }
    for (const k of SHARED)
      for (const list of [HRRR, RRFS])
        expect(list.some((p) => p.key === k)).toBe(true);
  });

  it("paint rain, snow and ice each in its own colors, and nothing where nothing falls", () => {
    const grid = {
      kind: "latlon" as const,
      ni: 8,
      nj: 4,
      lat1: 34,
      lon1: 260,
      di: 1,
      dj: 1,
      southward: true,
    };
    const kinds = new Uint8Array(32).map((_, i) =>
      i % 8 < 3 ? 0 : i % 8 < 6 ? 1 : NONE,
    );
    const d = paintIndex(
      { grid, values: new Float32Array(32).fill(30), kinds },
      { levels: [5, 30, 60] },
      ["#00ff00", "#00ff00", "#00ff00", "#0000ff", "#0000ff", "#0000ff"],
      [-100, 31, -93, 34],
      70,
    );
    const color = (x: number) => d.pal[d.idx[10 * 70 + x]];
    expect(color(10)).toEqual([0, 255, 0, 255]);
    expect(color(45)).toEqual([0, 0, 255, 255]);
    expect(color(68)[3]).toBe(0);
  });
});

describe("maps with nothing at hour 0", () => {
  const run = { hours: [0, 1, 2, 3], tpl: "" };
  it("open one step in, on both kinds of step", () => {
    expect(hoursFor(run, "2026122600", { late: true })).toEqual([1, 2, 3]);
    expect(hoursFor(run, "2026122600", {})).toEqual([0, 1, 2, 3]);
    const fine = { hours: [0, 0.25, 0.5], tpl: "" };
    expect(
      hoursFor(
        { ...run, fine },
        "2026122600",
        { late: true, fine: true },
        true,
      ),
    ).toEqual([0.25, 0.5]);
  });
  it("covers every hourly maximum and total the RRFS and GFS leave out", () => {
    const late = (l: { key: string; late?: boolean }[]) =>
      l.filter((p) => p.late).map((p) => p.key);
    expect(late(RRFS)).toHaveLength(12);
    expect(late(GFS).sort()).toEqual(["apcp", "convp", "snow6"]);
    // Hourly maximums are named so in the file.
    for (const p of RRFS)
      if (/:(MXUPHL|MAXREF|MAXUVV|MAXDVV|LTNG|HAIL|ASNOW)/.test(p.match))
        expect(p.late, p.key).toBe(true);
  });
});
