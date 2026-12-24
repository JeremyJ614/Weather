import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/* One watcher for the site: tests drive it by hand. */
type Told = (e: { target: Element; isIntersecting: boolean }[]) => void;
let tell: Told[] = [];
const watched = new Set<Element>();
class FakeEye {
  constructor(cb: Told) {
    tell.push(cb);
  }
  observe(el: Element) {
    watched.add(el);
  }
  unobserve(el: Element) {
    watched.delete(el);
  }
}
const show = (el: Element, on: boolean) =>
  tell.forEach((f) => f([{ target: el, isIntersecting: on }]));
const starts = (el: Element, name: string) => {
  const e = new Event("animationstart", { bubbles: true });
  Object.assign(e, { animationName: name, pseudoElement: "" });
  el.dispatchEvent(e);
};

describe("rest off screen", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
    tell = [];
    watched.clear();
    vi.stubGlobal("IntersectionObserver", FakeEye);
    document.getAnimations = () => [];
    document.body.innerHTML = `<div id="box"><i id="cloud" style="animation-iteration-count: infinite"></i><i id="rise" style="animation-iteration-count: 1"></i></div>`;
  });
  afterEach(() => vi.useRealTimers());
  const el = (id: string) => document.getElementById(id)!;

  it("pauses an endless animation while its box is off screen, never one that ends", async () => {
    const { restOffScreen } = await import("@/features/shell/rest");
    const stop = restOffScreen();
    starts(el("cloud"), "drift");
    starts(el("rise"), "rise");
    vi.advanceTimersByTime(300);
    // The box is watched: the cloud itself drifts out of view and would never come back.
    expect([...watched]).toEqual([el("box")]);
    show(el("box"), false);
    expect(el("cloud").hasAttribute("data-off")).toBe(true);
    expect(el("rise").hasAttribute("data-off")).toBe(false);
    show(el("box"), true);
    expect(el("cloud").hasAttribute("data-off")).toBe(false);
    show(el("box"), false);
    stop();
    expect(el("cloud").hasAttribute("data-off")).toBe(false);
    expect(watched.size).toBe(0);
  });

  it("draws only what is on screen, from one clock", async () => {
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal("requestAnimationFrame", (f: FrameRequestCallback) =>
      frames.push(f),
    );
    const { everyFrame } = await import("@/lib/motion/clock");
    const seen: string[] = [];
    const a = everyFrame(el("cloud"), () => seen.push("a"));
    const b = everyFrame(el("rise"), () => seen.push("b"));
    expect(frames).toHaveLength(0);
    show(el("cloud"), true);
    show(el("rise"), true);
    expect(frames).toHaveLength(1);
    frames.shift()!(16);
    expect(seen).toEqual(["a", "b"]);
    show(el("rise"), false);
    frames.shift()!(32);
    expect(seen).toEqual(["a", "b", "a"]);
    a();
    b();
    frames.shift()!(48);
    expect(frames).toHaveLength(0);
  });
});
