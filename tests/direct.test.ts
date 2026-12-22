import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { countOpen, likely } from "@/features/menus/often";
import { shared } from "@/lib/net/shared";
import { pointAlerts } from "@/lib/nws/point";
import { sessionToken } from "@/lib/supabase/direct";
import { NO_FORECAST } from "@/lib/weather/bundle";
import { placeAt, weatherAt } from "@/lib/weather/here";

const rpc = vi.fn();
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ supabaseAdmin: () => ({ rpc }) }));
vi.mock("@/lib/ops/usage", () => ({ track: () => {} }));
vi.mock("@/lib/jobs/oidc", () => ({ isJobsToken: async () => false }));

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe("the member's token, read from the session cookie", () => {
  const url = "https://abc.supabase.co";
  const cookie = (expires_at: number, name = "José") =>
    "base64-" +
    Buffer.from(
      JSON.stringify({ access_token: "tok", expires_at, user: { name } }),
    ).toString("base64url");
  const later = Math.floor(Date.now() / 1000) + 3600;

  it("reads a whole cookie, and one split in parts", () => {
    const c = cookie(later);
    expect(sessionToken(`a=1; sb-abc-auth-token=${c}; b=2`, url)).toBe("tok");
    expect(
      sessionToken(
        `sb-abc-auth-token.1=${c.slice(40)}; sb-abc-auth-token.0=${c.slice(0, 40)}`,
        url,
      ),
    ).toBe("tok");
  });

  it("leaves a session that ran out, is broken or isn't there to the server", () => {
    const old = cookie(Math.floor(Date.now() / 1000) + 20);
    expect(sessionToken(`sb-abc-auth-token=${old}`, url)).toBeNull();
    expect(sessionToken("sb-abc-auth-token=base64-!!", url)).toBeNull();
    expect(sessionToken("sb-other-auth-token=x", url)).toBeNull();
    expect(sessionToken("", url)).toBeNull();
  });
});

describe("the pages worth loading ahead", () => {
  const menu = ["warnings-reports", "radar", "spc-probability", "tv", "game"];

  it("starts with the menu's first pages, without the one that's open", () => {
    expect(likely(menu, "radar")).toEqual([
      "warnings-reports",
      "spc-probability",
      "tv",
    ]);
  });

  it("puts what this person opens most first", () => {
    for (let i = 0; i < 5; i++) countOpen("game");
    for (let i = 0; i < 3; i++) countOpen("tv");
    countOpen("spc-probability");
    expect(likely(menu, "")).toEqual(["game", "tv", "warnings-reports"]);
    // A page that isn't in their menu is never loaded for them.
    for (let i = 0; i < 9; i++) countOpen("admin");
    expect(likely(menu, "")).not.toContain("admin");
  });

  it("fades old habits instead of counting for ever", () => {
    for (let i = 0; i < 300; i++) countOpen("game");
    expect(JSON.parse(localStorage.getItem("sswx-often")!).game).toBeLessThan(
      42,
    );
  });
});

describe("one shared answer", () => {
  it("is worked out once for everyone who asks at the same time, and again when it runs out", async () => {
    vi.useFakeTimers();
    const make = vi.fn(async () => ({ n: 1 }));
    const [a, b] = await Promise.all([
      shared("t:a", 1000, make),
      shared("t:a", 1000, make),
    ]);
    expect(a).toBe(b);
    expect(make).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1001);
    await shared("t:a", 1000, make);
    expect(make).toHaveBeenCalledTimes(2);
  });

  it("never keeps a failure or an empty answer", async () => {
    const bad = vi.fn(async () => {
      throw new Error("no");
    });
    await expect(shared("t:b", 9e5, bad)).rejects.toThrow("no");
    await expect(shared("t:b", 9e5, bad)).rejects.toThrow("no");
    expect(bad).toHaveBeenCalledTimes(2);
    const none = vi.fn(async () => null);
    await shared("t:c", 9e5, none);
    await shared("t:c", 9e5, none);
    expect(none).toHaveBeenCalledTimes(2);
  });
});

describe("the alerts at a place", () => {
  const box = (x: number, y: number) => ({
    type: "Polygon" as const,
    coordinates: [
      [
        [x - 1, y - 1],
        [x + 1, y - 1],
        [x + 1, y + 1],
        [x - 1, y + 1],
        [x - 1, y - 1],
      ],
    ],
  });
  const alert = (
    id: string,
    severity: string,
    geometry: ReturnType<typeof box> | null,
    messageType = "Alert",
  ) => ({
    geometry,
    properties: { id, event: id, severity, messageType, expires: "2026-12-22" },
  });

  it("counts a polygon only when the place is inside it, a zone always", () => {
    const list = pointAlerts(
      [
        alert("zone", "Minor", null),
        alert("inside", "Extreme", box(-97, 33)),
        alert("elsewhere", "Extreme", box(-90, 40)),
        alert("ended", "Extreme", null, "Cancel"),
        alert("inside", "Extreme", box(-97, 33)),
      ],
      33,
      -97,
    );
    expect(list.map((a) => a.id)).toEqual(["inside", "zone"]);
    expect(list[0].headline).toBe("inside");
  });
});

describe("a place's forecast, from the browser", () => {
  const POINT = {
    properties: {
      gridId: "FWD",
      forecast: "https://api.weather.gov/gridpoints/FWD/1,1/forecast",
      forecastHourly:
        "https://api.weather.gov/gridpoints/FWD/1,1/forecast/hourly",
      timeZone: "America/Chicago",
      radarStation: "KFWS",
      relativeLocation: { properties: { city: "Dallas", state: "TX" } },
    },
  };
  const PERIODS = {
    properties: {
      periods: [
        {
          name: "Tonight",
          startTime: "2026-12-22T18:00:00-06:00",
          isDaytime: false,
          temperature: 41,
          windSpeed: "5 mph",
          windDirection: "N",
          shortForecast: "Clear",
          detailedForecast: "Clear.",
        },
      ],
    },
  };
  const OURS = { place: { label: "Ours, TX" }, daily: [], hourly: [] };
  const seen: string[] = [];
  const answer = (rules: [RegExp, number, unknown][]) =>
    vi.stubGlobal("fetch", async (url: string) => {
      seen.push(url);
      const [, status, body] = rules.find(([re]) => re.test(url))!;
      return new Response(JSON.stringify(body), { status });
    });
  beforeEach(() => void (seen.length = 0));

  it("asks NWS itself and remembers the grid point", async () => {
    answer([
      [/\/points\//, 200, POINT],
      [/gridpoints/, 200, PERIODS],
      [/api\/weather/, 200, OURS],
    ]);
    const w = await weatherAt(32.7767, -96.797);
    expect(w.place.label).toBe("Dallas, TX");
    expect(w.daily[0].temp).toBe(41);
    expect(seen[0]).toBe("https://api.weather.gov/points/32.78,-96.8");
    await weatherAt(32.7767, -96.797);
    expect(seen.filter((u) => u.includes("/points/"))).toHaveLength(1);
    expect(seen.some((u) => u.includes("/api/weather"))).toBe(false);
  });

  it("falls back to our server when NWS fails, and looks the grid point up again", async () => {
    answer([
      [/\/points\//, 200, POINT],
      [/gridpoints/, 404, {}],
      [/api\/weather/, 200, OURS],
    ]);
    expect((await weatherAt(32.7767, -96.797)).place.label).toBe("Ours, TX");
    expect((await placeAt(32.7767, -96.797)).label).toBe("Dallas, TX");
    expect(seen.filter((u) => u.includes("/points/"))).toHaveLength(2);
  });

  it("says so when NWS doesn't cover the place, without asking twice", async () => {
    answer([
      [/\/points\//, 404, {}],
      [/api\/weather/, 200, OURS],
    ]);
    await expect(weatherAt(51.5, -0.12)).rejects.toThrow(NO_FORECAST);
    expect(seen).toHaveLength(1);
  });
});

describe("a job's token", () => {
  const ask = async (token: string) => {
    const { cronAuthorized } = await import("@/lib/ops/cron-auth");
    return cronAuthorized(
      new Request("https://x.test/api/cron/notify", {
        headers: { authorization: `Bearer ${token}` },
      }),
    );
  };

  it("is asked about once when it's wrong, every time when it's right", async () => {
    rpc.mockImplementation(async (_: string, { t }: { t: string }) => ({
      data: t === "good",
    }));
    expect(await ask("bad")).toBe(false);
    expect(await ask("bad")).toBe(false);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(await ask("good")).toBe(true);
    expect(await ask("good")).toBe(true);
    expect(rpc).toHaveBeenCalledTimes(3);
  });

  it("isn't written off because the database didn't answer", async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: "down" } });
    expect(await ask("later")).toBe(false);
    rpc.mockResolvedValueOnce({ data: true });
    expect(await ask("later")).toBe(true);
  });
});
