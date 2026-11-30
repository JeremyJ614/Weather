import { describe, expect, it, vi } from "vitest";
import { dateHint, placeholderTime, resolveTime } from "@/lib/dat/timing";

const at = (iso: string) => Date.parse(iso);

describe("survey times typed in after the storm", () => {
  it("spots a placeholder: start = end, or minutes before the survey was made", () => {
    const t = at("2026-11-22T22:56:49Z");
    expect(placeholderTime({ starttime: t, endtime: t })).toBe(true);
    expect(
      placeholderTime({
        starttime: t,
        endtime: t + 600_000,
        created_date: t + 120_000,
      }),
    ).toBe(true);
    expect(
      placeholderTime({
        starttime: t,
        endtime: t + 600_000,
        created_date: t + 3 * 864e5,
      }),
    ).toBe(false);
  });

  it("reads the date in the survey's name", () => {
    expect(dateHint("Palm Beach Tornado 11/21/26")).toBe("2026-11-21");
    expect(dateHint("EF1 near Town 4/2/2025")).toBe("2025-04-02");
    expect(dateHint("Lake County tornado")).toBeNull();
  });

  it("takes the storm reports along the path", async () => {
    const lsr = {
      features: [
        {
          properties: {
            type: "D",
            lat: 26.48,
            lon: -80.15,
            valid: "2026-11-21T23:19:00Z",
          },
        },
        {
          properties: {
            type: "D",
            lat: 26.41,
            lon: -80.19,
            valid: "2026-11-21T23:24:00Z",
          },
        },
        {
          properties: {
            type: "D",
            lat: 30.4,
            lon: -84.2,
            valid: "2026-11-21T20:00:00Z",
          },
        },
      ],
    };
    const f = vi.fn(async (_url: string) => new Response(JSON.stringify(lsr)));
    const r = await resolveTime(
      {
        path: [
          [-80.199, 26.398],
          [-80.147, 26.496],
        ],
        start: at("2026-11-22T22:56:49Z") / 1000,
        eventId: "Palm Beach Tornado 11/21/26",
        lengthMi: 7.64,
        wfo: "MFL",
      },
      { fetchImpl: f as unknown as typeof fetch },
    );
    expect(r?.source).toBe("reports");
    expect(new Date(r!.start * 1000).toISOString()).toBe(
      "2026-11-21T23:16:00.000Z",
    );
    expect(String(f.mock.calls[0][0])).toContain("wfos=MFL");
  });
});
