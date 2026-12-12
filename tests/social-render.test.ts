import { describe, expect, it } from "vitest";
import {
  KEPT_CAP_BYTES,
  cleanSpec,
  keepRoom,
  mergeJobs,
  minutesLeft,
  type RenderJob,
} from "@/lib/social/jobs";
import { renderArgs } from "@/app/tv-render/args";
import { GUEST_PATHS } from "@/lib/nav/guest";
import {
  barOf,
  ffmpegArgs,
  fileOf,
  frameName,
  parseFrameUrl,
  renderUrl,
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
