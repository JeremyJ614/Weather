import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

describe("big records stored packed", () => {
  it("comes back exactly as it went in, at a fraction of the size", async () => {
    const { packed, unpacked } = await import("@/lib/db/packed");
    const map = {
      cycle: "2026122418",
      points: Array.from({ length: 400 }, (_, i) => ({
        lat: 30 + i / 100,
        lon: -95 - i / 100,
        chance: i % 7,
      })),
    };
    const row = packed(map, { days: [{ date: "2026-12-24" }] });
    expect(unpacked(row)).toEqual(map);
    // SQL still reads the open part by path.
    expect((row as unknown as { days: { date: string }[] }).days[0].date).toBe(
      "2026-12-24",
    );
    expect(JSON.stringify(row).length).toBeLessThan(
      JSON.stringify(map).length / 4,
    );
  });

  it("still reads a row saved before packing, and an empty one", async () => {
    const { unpacked } = await import("@/lib/db/packed");
    const old = { areas: [1, 2], cycle: "2026122412" };
    expect(unpacked(old)).toBe(old);
    expect(unpacked(null)).toBeNull();
  });
});

describe("pages that refresh when their data changes", () => {
  it("names every one-degree square a county touches", async () => {
    const { surveyCells } = await import("@/lib/tornado/dat");
    expect(surveyCells([-97.4, 34.9, -96.8, 35.2])).toEqual([
      "survey:-98:34",
      "survey:-97:34",
      "survey:-98:35",
      "survey:-97:35",
    ]);
    expect(surveyCells([-180, 0, 180, 90]).length).toBeLessThanOrEqual(128);
  });
});

describe("the key for paying inside the site", () => {
  it("takes a publishable key and nothing secret", async () => {
    const { cleanPk } = await import("@/lib/billing/checkout");
    const body = "A".repeat(24);
    expect(cleanPk(` pk_live_${body} `)).toBe(`pk_live_${body}`);
    expect(cleanPk(`sk_live_${body}`)).toBe("");
    expect(cleanPk(`rk_live_${body}`)).toBe("");
    expect(cleanPk("pk_live_short")).toBe("");
    expect(cleanPk(null)).toBe("");
  });
});
