import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  KEPT_CAP_BYTES,
  cleanSpec,
  keepRoom,
  mergeJobs,
  minutesLeft,
  stallOf as adminStall,
  type RenderJob,
} from "@/lib/social/jobs";
import { renderArgs } from "@/app/tv-render/args";
import { said } from "@/features/social/said";
import { GUEST_PATHS } from "@/lib/nav/guest";
import {
  barOf,
  ffmpegArgs,
  fileOf,
  frameName,
  FPS,
  framesOf,
  limitOf,
  MAX_BYTES,
  parseFrameUrl,
  rangesOf,
  renderUrl,
  shardsOf,
  stallOf,
  tighter,
} from "../scripts/social/lib.mjs";

const known = (s: string) => s === "spc-d1-cat" || s === "tracks-warn";
const good = {
  scene: "spc-d1-cat",
  src: "/tv?scene=spc-d1-cat&clean=1&fit=facebook",
  fit: "facebook",
  kind: "video",
  max: true,
  secs: 10,
  brand: true,
  style: "satellite-3d",
  view: { center: [-98, 37], zoom: 5, pitch: 40, bearing: 10 },
  label: "Today's severe risk · Facebook feed",
};

describe("cleanSpec (what the browser may queue)", () => {
  it("takes the Social Corner's own settings and sizes the post from its shape", () => {
    const c = cleanSpec(good, known);
    expect("spec" in c && c.spec).toMatchObject({
      scene: "spc-d1-cat",
      fit: "facebook",
      fitW: 1080,
      fitH: 1350,
      kind: "video",
      style: "satellite-3d",
      secs: 10,
    });
  });
  it("refuses an address that is not a /tv page for the same scene and fit", () => {
    for (const src of [
      "https://evil.test/tv?scene=spc-d1-cat&clean=1&fit=facebook",
      "/admin?scene=spc-d1-cat&clean=1&fit=facebook",
      "/tv?scene=tracks-warn&clean=1&fit=facebook",
      "/tv?scene=spc-d1-cat&fit=facebook",
      "/tv?scene=spc-d1-cat&clean=1&fit=link",
      "/tv?scene=spc-d1-cat&clean=1&fit=facebook<script>",
      `/tv?scene=spc-d1-cat&clean=1&fit=facebook&o.x=${"a".repeat(700)}`,
    ])
      expect(cleanSpec({ ...good, src }, known)).toHaveProperty("error");
  });
  it("refuses unknown scenes, kinds, basemaps and lengths", () => {
    expect(cleanSpec({ ...good, scene: "nope" }, known)).toHaveProperty(
      "error",
    );
    expect(cleanSpec({ ...good, kind: "image" }, known)).toHaveProperty(
      "error",
    );
    expect(cleanSpec({ ...good, style: "x-ray" }, known)).toHaveProperty(
      "error",
    );
    expect(cleanSpec({ ...good, secs: 1 }, known)).toHaveProperty("error");
    expect(cleanSpec({ ...good, secs: 500 }, known)).toHaveProperty("error");
    expect(cleanSpec({ ...good, secs: "10" }, known)).toHaveProperty("error");
    expect(cleanSpec(null, known)).toHaveProperty("error");
  });
  it("drops a map view that is out of range and keeps the rest", () => {
    const c = cleanSpec(
      { ...good, view: { center: [500, 37], zoom: 5 } },
      known,
    );
    expect("spec" in c && c.spec.view).toBeNull();
    expect("spec" in c && c.spec.kind).toBe("video");
  });
  it("cleans the label and rounds the length to half a second", () => {
    const c = cleanSpec(
      { ...good, label: "  Hi\u0000 there  ", secs: 10.26 },
      known,
    );
    expect("spec" in c && c.spec.label).toBe("Hi there");
    expect("spec" in c && c.spec.secs).toBe(10.5);
  });
});

describe("minutesLeft", () => {
  const now = Date.parse("2026-12-12T10:00:00Z");
  it("counts the minutes a ready file still waits, rounded up", () => {
    expect(
      minutesLeft({ status: "done", expires_at: "2026-12-12T11:30:10Z" }, now),
    ).toBe(91);
    expect(
      minutesLeft({ status: "done", expires_at: "2026-12-12T09:00:00Z" }, now),
    ).toBe(0);
  });
  it("is null for anything that is not ready", () => {
    expect(
      minutesLeft({ status: "working", expires_at: null }, now),
    ).toBeNull();
    expect(
      minutesLeft(
        { status: "expired", expires_at: "2026-12-12T11:00:00Z" },
        now,
      ),
    ).toBeNull();
  });
});

describe("render page address", () => {
  const job = {
    src: good.src,
    kind: "gif",
    max_quality: false,
    secs: 6,
    brand: false,
    fit_w: 1080,
    fit_h: 1350,
    style: "satellite-3d",
    view: good.view,
  };
  it("carries every setting, and renderArgs reads them back", () => {
    const url = new URL(renderUrl("https://weather.sswx.space/", job));
    expect(url.pathname).toBe("/tv-render");
    const a = renderArgs(url.search);
    expect(a).toMatchObject({
      src: good.src,
      kind: "gif",
      max: false,
      secs: 6,
      brand: false,
      style: "satellite-3d",
      w: 1080,
      h: 1350,
      view: good.view,
    });
  });
  it("renderArgs refuses anything that is not a /tv page and bounds the numbers", () => {
    expect(renderArgs("?src=https%3A%2F%2Fevil.test%2F")).toBeNull();
    expect(renderArgs("?src=%2Fadmin")).toBeNull();
    expect(renderArgs("")).toBeNull();
    const a = renderArgs(
      `?src=${encodeURIComponent(good.src)}&secs=9999&w=1&h=99999&style=x`,
    );
    expect(a).toMatchObject({
      secs: 120,
      w: 200,
      h: 4000,
      style: null,
      kind: "video",
    });
  });
});

describe("how long a clip may take", () => {
  const min = (ms: number) => Math.round(ms / 60_000);
  const clip = (secs: number, max: boolean, kind = "video") => ({
    kind,
    secs,
    max_quality: max,
  });
  it("gives a long or Highest clip the time it needs, inside the workflow's cap", () => {
    expect(min(limitOf(clip(10, false)))).toBe(35);
    expect(min(limitOf(clip(36, false)))).toBe(68);
    expect(min(limitOf(clip(36, true)))).toBe(118);
    expect(min(limitOf(clip(110, true)))).toBe(230);
    const cap = Number(
      /timeout-minutes: (\d+)/.exec(
        readFileSync(".github/workflows/social-render.yml", "utf8"),
      )?.[1],
    );
    const run = Number(
      /RUN_MS = (\d+) \* 60_000/.exec(
        readFileSync("scripts/social/render.mjs", "utf8"),
      )?.[1],
    );
    expect(run + min(limitOf(clip(120, true)))).toBeLessThan(cap);
  });
  it("the admin page and the worker give up on a clip at the same moment", () => {
    for (const secs of [2, 10, 36, 60, 110])
      for (const max of [false, true])
        for (const kind of ["video", "gif"]) {
          const j = clip(secs, max, kind);
          expect(adminStall(j)).toBeCloseTo(stallOf(j), 3);
          expect(stallOf(j)).toBeGreaterThan(limitOf(j));
        }
  });
});

describe("a file that fits the free plan's 50 MB", () => {
  it("packs a video that came out too large tighter, about as much as it needs", () => {
    expect(tighter(16, 100_000_000)).toBe(23);
    expect(tighter(16, 51_000_000)).toBe(17);
    expect(tighter(23, 52_000_000)).toBe(24);
    // Halving takes six steps, so one more try is enough for a film three times the limit.
    const crf = tighter(16, 150_000_000)!;
    expect(150_000_000 / 2 ** ((crf - 16) / 6)).toBeLessThan(MAX_BYTES);
  });
  it("stops where a file would look bad", () => {
    expect(tighter(16, 5_000_000_000)).toBe(34);
    expect(tighter(34, 60_000_000)).toBeNull();
  });
  it("uses the rate it is given, and the best one otherwise", () => {
    const o = { kind: "video", fps: 24, dir: "/f", ext: "jpg", out: "/o.mp4" };
    const at = (a: string[]) => a[a.indexOf("-crf") + 1];
    expect(at(ffmpegArgs(o))).toBe("16");
    expect(at(ffmpegArgs({ ...o, crf: 23 }))).toBe("23");
  });
});

describe("why a file was refused", () => {
  it("keeps the reason of an error from inside the filmed page's frame", () => {
    // Another window's Error: the same shape, not this window's class.
    const theirs = { name: "Error", message: "There is no chase on this day." };
    expect(theirs instanceof Error).toBe(false);
    expect(said(theirs, "It failed.")).toBe("There is no chase on this day.");
    expect(said(new Error("Mine."), "It failed.")).toBe("Mine.");
    expect(said(null, "It failed.")).toBe("It failed.");
    expect(said("text", "It failed.")).toBe("It failed.");
    expect(said({ message: "" }, "It failed.")).toBe("It failed.");
  });
});

describe("worker helpers", () => {
  it("numbers frames so ffmpeg reads them in order", () => {
    expect(frameName(0, "jpg")).toBe("000000.jpg");
    expect(frameName(1234, "png")).toBe("001234.png");
  });
  it("reads a posted frame's address and refuses others", () => {
    expect(parseFrameUrl("http://x.test/__sswx/frame?n=12&ms=41.67")).toEqual({
      n: 12,
      ms: 41.67,
    });
    expect(parseFrameUrl("http://x.test/__sswx/frame?n=-1")).toBeNull();
    expect(parseFrameUrl("http://x.test/__sswx/frame?n=1.5")).toBeNull();
    expect(parseFrameUrl("http://x.test/other?n=1")).toBeNull();
    expect(parseFrameUrl("not a url")).toBeNull();
  });
  it("makes an MP4 with even sides, BT.709 color and the index first", () => {
    const a = ffmpegArgs({
      kind: "video",
      fps: 30,
      dir: "/f",
      ext: "jpg",
      out: "/o.mp4",
    });
    expect(a).toEqual(
      expect.arrayContaining([
        "-framerate",
        "30",
        "libx264",
        "+faststart",
        "-an",
      ]),
    );
    expect(a.join(" ")).toContain("trunc(iw/2)*2");
    expect(a.join(" ")).toContain("yuv420p");
    expect(a.at(-1)).toBe("/o.mp4");
    expect(a).toContain("/f/%06d.jpg");
  });
  it("makes a GIF with its own palette at the clip's frame rate, looping forever", () => {
    const a = ffmpegArgs({
      kind: "gif",
      fps: 12.5,
      dir: "/f",
      ext: "png",
      out: "/o.gif",
    });
    expect(a).toEqual(
      expect.arrayContaining(["-framerate", "12.5", "-loop", "0"]),
    );
    expect(a.join(" ")).toContain("palettegen");
    expect(a.join(" ")).toContain("paletteuse");
    expect(a.at(-1)).toBe("/o.gif");
  });
  it("names the file and keeps the bar's last stretch for the encode", () => {
    expect(fileOf("abc", "gif")).toEqual({
      name: "abc.gif",
      ext: "gif",
      type: "image/gif",
    });
    expect(fileOf("abc", "video")).toEqual({
      name: "abc.mp4",
      ext: "mp4",
      type: "video/mp4",
    });
    expect(barOf(1)).toBeLessThan(0.9);
    expect(barOf(-1)).toBe(0);
    expect(barOf(0.5)).toBeGreaterThan(0.4);
  });
});

describe("the server render's browser is a guest", () => {
  it("may open the render page and the TV page it frames, and nothing near them", () => {
    expect(GUEST_PATHS.test("/tv-render")).toBe(true);
    expect(GUEST_PATHS.test("/tv")).toBe(true);
    expect(GUEST_PATHS.test("/tv-renders")).toBe(false);
    expect(GUEST_PATHS.test("/admin/social")).toBe(false);
  });
});

describe("kept files", () => {
  const job = (id: string, created_at: string) =>
    ({ id, created_at, kept: true }) as RenderJob;
  it("fit until the allowance is full", () => {
    expect(keepRoom(0, 50 * 1024 * 1024)).toBe(true);
    expect(keepRoom(KEPT_CAP_BYTES - 10, 10)).toBe(true);
    expect(keepRoom(KEPT_CAP_BYTES - 10, 11)).toBe(false);
    expect(keepRoom(KEPT_CAP_BYTES, 0)).toBe(true);
  });
  it("keep well under Supabase's free 1 GB of file storage", () => {
    expect(KEPT_CAP_BYTES).toBeLessThanOrEqual(512 * 1024 * 1024);
  });
  it("have no clock, so nothing counts down", () => {
    expect(
      minutesLeft({ status: "done", expires_at: null, kept: true } as never),
    ).toBeNull();
  });
  it("join the newest jobs once, newest first", () => {
    const latest = [
      job("c", "2026-12-12T10:00:00Z"),
      job("b", "2026-12-12T09:00:00Z"),
    ];
    const kept = [
      job("b", "2026-12-12T09:00:00Z"),
      job("a", "2026-12-01T09:00:00Z"),
    ];
    expect(mergeJobs(latest, kept).map((j) => j.id)).toEqual(["c", "b", "a"]);
    expect(mergeJobs([], [])).toEqual([]);
  });
});

describe("parallel render of a clip", () => {
  it("plays at the same rates as the page", async () => {
    const { readFileSync } = await import("node:fs");
    const src = readFileSync("src/features/social/make.ts", "utf8");
    const num = (k: string) =>
      Number(new RegExp(`const FPS_${k} = ([\\d.]+);`).exec(src)?.[1]);
    expect(FPS).toEqual({
      std: num("STD"),
      high: num("HIGH"),
      gif: num("GIF"),
    });
    expect(framesOf({ kind: "video", max_quality: false, secs: 16 })).toBe(384);
    expect(framesOf({ kind: "gif", max_quality: true, secs: 8 })).toBe(100);
  });
  it("splits only the Social Corner videos, and only long clips", () => {
    const job = { kind: "video", max_quality: false, secs: 16 };
    expect(shardsOf({ ...job, scene: "vid-lightning-night" }, 3)).toBe(3);
    expect(shardsOf({ ...job, scene: "tv-radar" }, 3)).toBe(1);
    expect(shardsOf({ ...job, scene: "vid-lightning-night", secs: 4 }, 3)).toBe(
      1,
    );
    expect(shardsOf({ ...job, scene: "vid-lightning-night" }, 1)).toBe(1);
    expect(shardsOf({ ...job, scene: "vid-lightning-night" }, 99)).toBe(6);
  });
  it("covers every frame once, in order", () => {
    for (const [n, k] of [
      [384, 3],
      [100, 3],
      [7, 6],
      [3, 6],
    ] as const) {
      const r = rangesOf(n, k);
      expect(r[0][0]).toBe(0);
      expect(r[r.length - 1][1]).toBe(n);
      r.forEach((p, i) => {
        expect(p[1]).toBeGreaterThan(p[0]);
        if (i) expect(p[0]).toBe(r[i - 1][1]);
      });
    }
  });
  it("asks the page for its part of the clip", () => {
    const job = {
      src: "/tv?scene=vid-x&clean=1",
      kind: "video",
      max_quality: false,
      secs: 16,
      brand: true,
      fit_w: 1080,
      fit_h: 1920,
    };
    const u = new URL(renderUrl("https://weather.sswx.space", job, [128, 256]));
    expect(u.searchParams.get("from")).toBe("128");
    expect(u.searchParams.get("to")).toBe("256");
    expect(
      new URL(renderUrl("https://weather.sswx.space", job)).searchParams.has(
        "from",
      ),
    ).toBe(false);
  });
});
