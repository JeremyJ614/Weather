// @vitest-environment node
import { beforeEach, describe, expect, it } from "vitest";
import {
  firstRangeFor,
  forgetLowestScans,
  openRanged,
  rememberLowestScan,
  RangeRefused,
} from "@/features/replay/radar/level2/ranged";

/** A file that honours `Range` the way the archive bucket does, and counts what it was asked. */
function server(size: number, honour = true) {
  const file = Uint8Array.from({ length: size }, (_, i) => i % 251);
  const asked: string[] = [];
  const fetcher = (async (_url: string, init?: RequestInit) => {
    const range = (init?.headers as Record<string, string> | undefined)?.Range;
    asked.push(range ?? "none");
    if (!honour || !range) return new Response(file, { status: 200 });
    const m = /bytes=(\d+)-(\d+)/.exec(range)!;
    const start = Number(m[1]);
    const end = Math.min(size - 1, Number(m[2]));
    if (start >= size) return new Response(null, { status: 416 });
    return new Response(file.slice(start, end + 1), { status: 206 });
  }) as unknown as typeof fetch;
  return { file, asked, fetcher };
}

async function drain(stream: ReadableStream<Uint8Array>) {
  const reader = stream.getReader();
  const parts: Uint8Array[] = [];
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    parts.push(value);
  }
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

describe("the front of a volume in byte ranges (Z4 c02)", () => {
  beforeEach(() => forgetLowestScans());

  it("reads a whole file in order, in as many ranges as it takes", async () => {
    const s = server(2500);
    const { stream, ranged } = await openRanged("u", {
      first: 1000,
      step: 600,
      fetcher: s.fetcher,
    });
    expect(ranged).toBe(true);
    const got = await drain(stream);
    expect(got.length).toBe(2500);
    expect(got).toEqual(s.file);
    expect(s.asked).toEqual([
      "bytes=0-999",
      "bytes=1000-1599",
      "bytes=1600-2199",
      "bytes=2200-2799",
    ]);
  });

  it("a file that ends exactly on a range boundary closes cleanly", async () => {
    const s = server(1600);
    const { stream } = await openRanged("u", {
      first: 1000,
      step: 600,
      fetcher: s.fetcher,
    });
    expect((await drain(stream)).length).toBe(1600);
  });

  it("a reader that stops early costs at most one range more than it read", async () => {
    const s = server(100_000);
    const { stream } = await openRanged("u", {
      first: 1000,
      step: 1000,
      fetcher: s.fetcher,
    });
    const reader = stream.getReader();
    await reader.read();
    await reader.read();
    await reader.cancel();
    await new Promise((r) => setTimeout(r, 20));
    expect(s.asked.length).toBeLessThanOrEqual(4);
  });

  it("a server that ignores Range is read as the whole file", async () => {
    const s = server(3000, false);
    const { stream, ranged } = await openRanged("u", {
      first: 1000,
      step: 600,
      fetcher: s.fetcher,
    });
    expect(ranged).toBe(false);
    expect((await drain(stream)).length).toBe(3000);
    expect(s.asked.length).toBe(1);
  });

  it("an error answer is a refusal that carries its status", async () => {
    const fetcher = (async () =>
      new Response("no", { status: 404 })) as unknown as typeof fetch;
    await expect(
      openRanged("u", { first: 10, step: 10, fetcher }),
    ).rejects.toBeInstanceOf(RangeRefused);
  });

  it("the first request is sized from what this radar needed last time", () => {
    expect(firstRangeFor("KFSD").first).toBe(2_031_616);
    rememberLowestScan("KFSD", 2_000_000);
    const { first } = firstRangeFor("KFSD");
    expect(first).toBeGreaterThanOrEqual(2_000_000 * 1.15);
    expect(first % 65_536).toBe(0);
    expect(firstRangeFor("KOAX").first).toBe(2_031_616);
    rememberLowestScan("KTLX", 30_000_000);
    expect(firstRangeFor("KTLX").first).toBeLessThanOrEqual(14_100_000);
  });
});
