// @vitest-environment node
// Next's server sets up its async storage with this before anything else.
import "next/dist/server/node-environment-baseline";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { workAsyncStorage } from "next/dist/server/app-render/work-async-storage.external";
import MemoryCacheHandler from "../cache-handler.cjs";

type Handler = {
  get(k: string, c?: object): Promise<{ value: unknown } | null>;
  set(k: string, d: unknown, c?: object): Promise<void>;
  revalidateTag(t: string | string[]): Promise<void>;
};
const make = () => new (MemoryCacheHandler as unknown as new () => Handler)();

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe("the data cache", () => {
  it("keeps a feed, and a setting for two minutes", async () => {
    const h = make();
    await h.set("feed", { kind: "FETCH", data: { body: "a" } });
    await h.set("setting", { data: { body: "b" } }, { tags: ["settings"] });
    vi.advanceTimersByTime(119_000);
    expect(await h.get("feed")).not.toBeNull();
    expect(await h.get("setting")).not.toBeNull();
    vi.advanceTimersByTime(2_000);
    expect(await h.get("feed")).not.toBeNull();
    expect(await h.get("setting")).toBeNull();
  });

  it("reads settings again when a stored page is rebuilt", async () => {
    const h = make();
    await h.set("setting", { data: { body: "b" } }, { tags: ["settings"] });
    await h.set("feed", { data: { body: "a" } });
    vi.advanceTimersByTime(6_000);
    const during = (k: string) =>
      workAsyncStorage.run({ isStaticGeneration: true } as never, () =>
        h.get(k),
      );
    expect(await during("feed")).not.toBeNull();
    expect(await during("setting")).toBeNull();
  });

  it("drops what a tag covers", async () => {
    const h = make();
    await h.set("setting", { data: { body: "b" } }, { tags: ["settings"] });
    vi.advanceTimersByTime(1);
    await h.revalidateTag("settings");
    expect(await h.get("setting")).toBeNull();
  });
});
