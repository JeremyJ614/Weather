import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { atOnce } from "@/lib/atOnce";
import type { DayJob } from "@/features/targetfilm/day";
import { mercBox, wholeUrl } from "@/features/replay/radar/source";
import { verdictOf, type VerifyDay } from "@/lib/chase/verify";
import { standing } from "@/lib/targetfilm/sky";
import { buildFilm } from "@/lib/targetfilm/story";

/** Every picture "decodes" to its own size, all of it rain. */
vi.mock("@/features/replay/radar/tileDecode", () => ({
  decodeBlob: async (b: { w: number; h: number }) => ({
    data: new Uint8Array(b.w * b.h).fill(120),
    w: b.w,
    h: b.h,
    withData: b.w * b.h,
    maxIndex: 120,
  }),
}));

const rest = (ms = 0) => new Promise((ok) => setTimeout(ok, ms));
const job = (id: number, nx = 4, ny = 3): DayJob => ({
  id,
  what: "frame",
  key: `k${id}`,
  t: Date.UTC(2026, 11, 22, 17, 5 * id),
  region: { z: 6, x: 14, y: 24, nx, ny },
});

/** The archive: `tile` and `whole` answer, or throw. */
function archive(o: {
  tile: (url: string, nth: number) => void;
  whole?: () => void;
}) {
  const seen = { tiles: 0, wholes: 0, now: 0, most: 0, cache: new Set() };
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    seen.now++;
    seen.most = Math.max(seen.most, seen.now);
    seen.cache.add(init.cache);
    try {
      await rest(1);
      if (init.signal?.aborted) throw new Error("aborted");
      const wms = url.includes("/wms/");
      if (wms) seen.wholes++;
      else seen.tiles++;
      if (wms) o.whole?.();
      else o.tile(url, seen.tiles);
      const q = new URL(url).searchParams;
      const size = wms
        ? { w: Number(q.get("WIDTH")), h: Number(q.get("HEIGHT")) }
        : { w: 256, h: 256 };
      return { ok: true, status: 200, blob: async () => size };
    } finally {
      seen.now--;
    }
  });
  return seen;
}
const reader = async () => (await import("@/features/targetfilm/day")).work;

describe("the Map film's radar (bug 542)", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.unstubAllGlobals();
  });

  it("lets only so many jobs run at once, in order", async () => {
    const turn = atOnce(3);
    let now = 0;
    let most = 0;
    const done: number[] = [];
    await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        turn(async () => {
          most = Math.max(most, ++now);
          await rest(1);
          now--;
          done.push(i);
        }),
      ),
    );
    expect(most).toBe(3);
    expect(done).toEqual(Array.from({ length: 20 }, (_, i) => i));
    // One that fails gives its place back.
    await expect(
      turn(async () => {
        throw new Error("no");
      }),
    ).rejects.toThrow("no");
    expect(await turn(async () => 7)).toBe(7);
  });

  it("takes each picture in one piece, past the service worker", async () => {
    const seen = archive({ tile: () => {} });
    const work = await reader();
    const got = await Promise.all([1, 2, 3, 4].map((i) => work(job(i))));
    expect(seen).toMatchObject({ wholes: 4, tiles: 0, most: 4 });
    expect([...seen.cache]).toEqual(["force-cache"]);
    for (const g of got) {
      expect(g.data).toHaveLength(4 * 256 * 3 * 256);
      expect(g.wet).toBe(4 * 256 * 3 * 256);
    }
  });

  it("asks once more when it is hung up on", async () => {
    let n = 0;
    const seen = archive({
      tile: () => {},
      whole: () => {
        if (n++ === 0) throw new Error("connection reset");
      },
    });
    const work = await reader();
    expect((await work(job(1))).data).toBeDefined();
    expect(seen).toMatchObject({ wholes: 2, tiles: 0 });
  });

  it("goes tile by tile when the map service is down, six at a time", async () => {
    const seen = archive({
      tile: (_, n) => {
        if (n === 5) throw new Error("connection reset");
      },
      whole: () => {
        throw new Error("connection reset");
      },
    });
    const work = await reader();
    const got = await Promise.all([1, 2, 3, 4].map((i) => work(job(i))));
    for (const g of got) {
      expect(g.data!.every((v) => v === 120)).toBe(true);
      expect(g.wet).toBe(4 * 256 * 3 * 256);
    }
    // Every tile once, and the one that was dropped again.
    expect(seen.tiles).toBe(49);
    expect(seen.most).toBeLessThanOrEqual(6);
    // By now it asks for the tiles first.
    const wholes = seen.wholes;
    expect((await work(job(5))).data).toBeDefined();
    expect(seen.wholes).toBe(wholes);
  });

  it("says so when neither answers", async () => {
    archive({
      tile: () => {
        throw new Error("connection reset");
      },
      whole: () => {
        throw new Error("connection reset");
      },
    });
    const work = await reader();
    await expect(work(job(1))).rejects.toThrow("connection reset");
  });

  it("leaves out an empty picture in the middle of a storm, not a dry spell", () => {
    const at = (m: number) => m * 60_000;
    const t = [0, 20, 40, 60, 80].map(at);
    expect(standing(t, [9000, 0, 8000, undefined, 7000])).toEqual(
      [0, 40, 80].map(at),
    );
    expect(standing(t, [0, 0, 500, 0, 7000])).toEqual(t);
    const far = [0, 60, 120].map(at);
    expect(standing(far, [9000, 0, 9000])).toEqual(far);
  });

  it("asks the other service for exactly the same ground and moment", () => {
    const box = mercBox({ z: 1, x: 0, y: 0, nx: 1, ny: 1 });
    expect(box.map(Math.round)).toEqual([-20037508, 0, 0, 20037508]);
    const u = new URL(
      wholeUrl(Date.UTC(2026, 11, 22, 17, 57) / 1000, box, 256, 256),
    );
    expect(u.searchParams.get("TIME")).toBe("2026-12-22T17:55:00Z");
    expect(u.searchParams.get("BBOX")!.split(",")).toHaveLength(4);
  });
});

/** The Map film of a made-up day with one look, two targets and one tornado. */
const film = () => {
  const spot = (name: string, lat: number, lon: number) => ({
    place: `near ${name}`,
    lat,
    lon,
    peak: "2026-05-14T22:00:00Z",
    score: 66,
    cat: 4,
    torn: 10,
    storms: 60,
    bust: 20,
    mode: "Discrete supercells",
    near: {},
  });
  const spots = [spot("Tulsa, OK", 36.1, -95.9), spot("Hays, KS", 38.9, -99.3)];
  const d = {
    day: "2026-05-14",
    quiet: false,
    spcTop: 4,
    final: true,
    targets: spots,
    reports: [
      {
        t: Date.UTC(2026, 4, 14, 21, 40),
        la: 36.2,
        lo: -95.6,
        k: "t",
        m: null,
        p: "2 ENE Somewhere, OK",
      },
    ],
    warnings: [],
    tracks: [],
    missing: [],
    looks: [{ t: Date.UTC(2026, 4, 14, 13), spots, moves: [] }],
    paths: [],
    parts: [],
  } as unknown as VerifyDay;
  return buildFilm({ ...d, verdict: verdictOf(d) }, { secs: 36, kind: "map" })!;
};

describe("a film whose archive never answers", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("stops waiting within half a minute and says what is missing", async () => {
    vi.resetModules();
    vi.stubGlobal("Worker", undefined);
    let asked = 0;
    vi.stubGlobal(
      "fetch",
      (_: string, init: RequestInit) =>
        new Promise((_ok, no) => {
          asked++;
          init.signal!.addEventListener("abort", () =>
            no(new DOMException("gone", "AbortError")),
          );
        }),
    );
    const { DayReel } = await import("@/features/targetfilm/reel");
    await import("@/features/targetfilm/day");
    vi.useFakeTimers();
    const reel = new DayReel(() => {});
    const done = reel.plan(film(), "high", true);
    await vi.advanceTimersByTimeAsync(8_000);
    expect(reel.full).toBe(false);
    expect(reel.slow).toBe(true);
    await vi.advanceTimersByTimeAsync(17_000);
    await done;
    expect(reel).toMatchObject({ full: true, have: 0, short: "all" });
    expect(reel.why).toMatch(/no answer in/);
    // Not hundreds of asks at an archive that is down, and nothing left hanging.
    expect(asked).toBeLessThan(30);
    const then = asked;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(asked).toBe(then);
    reel.close();
  });
});

/** The service worker, run against a store that counts what is done to it. */
function helper(filled: number) {
  const count = { delete: 0, keys: 0, put: 0 };
  const stores = new Map<string, Map<string, unknown>>();
  const open = async (name: string) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const m = stores.get(name)!;
    const id = (r: string | { url: string }) =>
      typeof r === "string" ? r : r.url;
    return {
      match: async (r: { url: string }) => m.get(id(r)),
      put: async (r: { url: string }, x: unknown) => {
        count.put++;
        await rest();
        m.delete(id(r));
        m.set(id(r), x);
      },
      delete: async (r: { url: string }) => {
        count.delete++;
        await rest();
        return m.delete(id(r));
      },
      keys: async () => {
        count.keys++;
        return [...m.keys()].map((url) => ({ url }));
      },
    };
  };
  const on = new Map<string, (e: unknown) => void>();
  const res = () => ({
    ok: true,
    status: 200,
    type: "cors",
    headers: new Headers(),
    clone: () => ({ saved: true }),
  });
  new Function(
    "self",
    "caches",
    "location",
    "fetch",
    readFileSync("public/sw.js", "utf8"),
  )(
    { addEventListener: (k: string, f: (e: unknown) => void) => on.set(k, f) },
    { open, match: async () => undefined },
    { origin: "https://site.test" },
    async () => res(),
  );
  const tile = (i: number) =>
    `https://mesonet.agron.iastate.edu/c/tile.py/1.0.0/ridge::USCOMP-N0Q-202512221700/7/${i}/50.png`;
  const ask = async (i: number, cache = "default") => {
    let answered = false;
    const wait: Promise<unknown>[] = [];
    on.get("fetch")!({
      request: { method: "GET", url: tile(i), cache, destination: "" },
      respondWith: (p: Promise<unknown>) => {
        answered = true;
        wait.push(p);
      },
      waitUntil: (p: Promise<unknown>) => wait.push(p),
    });
    for (let n = 0; n < wait.length; n++) await wait[n];
    await rest(1);
    for (let n = 0; n < wait.length; n++) await wait[n];
    return answered;
  };
  const fill = async () => {
    const c = await open("sswx-radar-v1");
    for (let i = 0; i < filled; i++) await c.put({ url: tile(-1 - i) }, 1);
    count.put = count.delete = count.keys = 0;
  };
  return { count, ask, fill, size: () => stores.get("sswx-radar-v1")!.size };
}

describe("the service worker's radar store", () => {
  it("clears itself out in batches, however many pictures arrive together", async () => {
    const h = helper(400);
    await h.fill();
    for (let b = 0; b < 10; b++)
      await Promise.all(
        Array.from({ length: 48 }, (_, i) => h.ask(b * 48 + i)),
      );
    expect(h.count.put).toBe(480);
    // It was tens of thousands: every arrival cleared the same entries again.
    expect(h.count.delete).toBeLessThan(520);
    expect(h.count.keys).toBeLessThan(20);
    expect(h.size()).toBeLessThan(400 + 2 * 48);
  });

  it("leaves the films' own requests alone", async () => {
    const h = helper(0);
    await h.fill();
    expect(await h.ask(1)).toBe(true);
    expect(await h.ask(2, "force-cache")).toBe(false);
  });
});
