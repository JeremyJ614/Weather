import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pollWhileVisible } from "@/lib/client/poll";

const setVisible = (v: "visible" | "hidden") => {
  Object.defineProperty(document, "visibilityState", {
    value: v,
    configurable: true,
  });
  document.dispatchEvent(new Event("visibilitychange"));
};

describe("pollWhileVisible", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    setVisible("visible");
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("runs now, then every period", () => {
    const fn = vi.fn();
    const stop = pollWhileVisible(fn, 1000);
    expect(fn).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(3000);
    expect(fn).toHaveBeenCalledTimes(4);
    stop();
    vi.advanceTimersByTime(3000);
    expect(fn).toHaveBeenCalledTimes(4);
  });

  it("does nothing while hidden and catches up when shown", () => {
    const fn = vi.fn();
    const stop = pollWhileVisible(fn, 1000);
    setVisible("hidden");
    vi.advanceTimersByTime(10_000);
    expect(fn).toHaveBeenCalledTimes(1);
    setVisible("visible");
    expect(fn).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(1000);
    expect(fn).toHaveBeenCalledTimes(3);
    stop();
  });

  it("does not refetch on a quick look away", () => {
    const fn = vi.fn();
    const stop = pollWhileVisible(fn, 60_000);
    vi.advanceTimersByTime(5000);
    setVisible("hidden");
    setVisible("visible");
    expect(fn).toHaveBeenCalledTimes(1);
    stop();
  });

  it("waits for the page when it starts hidden", () => {
    setVisible("hidden");
    const fn = vi.fn();
    const stop = pollWhileVisible(fn, 1000);
    vi.advanceTimersByTime(5000);
    expect(fn).not.toHaveBeenCalled();
    setVisible("visible");
    expect(fn).toHaveBeenCalledTimes(1);
    stop();
  });

  it("can skip the first run", () => {
    const fn = vi.fn();
    const stop = pollWhileVisible(fn, 1000, { immediate: false });
    expect(fn).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1000);
    expect(fn).toHaveBeenCalledTimes(1);
    stop();
  });
});
