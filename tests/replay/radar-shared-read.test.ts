// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const volume = {
  key: "2025/06/21/KMVX/KMVX20250621_012028_V06",
  site: "KMVX",
  time: 0,
  url: "https://example.test/KMVX20250621_012028_V06",
  gz: false,
};

vi.mock("@/features/replay/radar/level2/volumes", () => ({
  volumesAround: async () => [volume],
  pickVolume: () => volume,
}));

import {
  NoScan,
  forgetScans,
  scanFor,
} from "@/features/replay/radar/level2/scan";

/** The archive answering the front of a file with bytes that are not a radar volume. */
function stubArchive() {
  const calls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: string, init?: RequestInit) => {
      calls.push((init?.headers as Record<string, string>).Range);
      await new Promise((r) => setTimeout(r, 20));
      return new Response(new Uint8Array(4096), { status: 206 });
    }),
  );
  return calls;
}

describe("two asks for one volume share a read (Z4 c02)", () => {
  beforeEach(() => forgetScans());
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("downloads the front of the file once for two callers", async () => {
    const calls = stubArchive();
    const a = scanFor("KMVX", 1);
    const b = scanFor("KMVX", 1);
    await expect(a).rejects.toBeInstanceOf(NoScan);
    await expect(b).rejects.toBeInstanceOf(NoScan);
    expect(calls.length).toBe(1);
  });

  it("a caller that leaves and is replaced inside the grace period keeps the download", async () => {
    const calls = stubArchive();
    const first = new AbortController();
    const a = scanFor("KMVX", 1, { signal: first.signal });
    a.catch(() => undefined);
    await new Promise((r) => setTimeout(r, 5));
    first.abort();
    const b = scanFor("KMVX", 1);
    await expect(b).rejects.toBeInstanceOf(NoScan);
    await expect(a).rejects.toMatchObject({ name: "AbortError" });
    expect(calls.length).toBe(1);
  });

  it("a volume with nothing readable is not downloaded again for a minute", async () => {
    const calls = stubArchive();
    await expect(scanFor("KMVX", 1)).rejects.toBeInstanceOf(NoScan);
    await expect(scanFor("KMVX", 1)).rejects.toBeInstanceOf(NoScan);
    expect(calls.length).toBe(1);
  });
});
