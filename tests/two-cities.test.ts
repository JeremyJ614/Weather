import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import {
  cityTemps,
  extremePair,
  liveTemps,
  oneCity,
} from "@/lib/extremes/cities";
import type { Row } from "@/lib/extremes/data";

const now = Date.parse("2026-12-15T18:00:00Z");
const row = (
  id: string,
  lat: number,
  lon: number,
  f: number,
  ago = 10,
): Row => ({
  station: id,
  name: id,
  state: "XX",
  lat,
  lon,
  utc_valid: new Date(now - ago * 60_000).toISOString(),
  local_date: "2026-12-15",
  tmpf: f,
  max_tmpf: f,
  min_tmpf: f,
  dwpf: null,
  gust: null,
  mslp: null,
});
const rows = [
  row("MIA", 25.79, -80.29, 84),
  row("FAR", 46.92, -96.81, -12),
  row("DFW", 32.9, -97.04, 48),
  row("OLD", 40.7, -74.0, 99, 400),
];

describe("tale of two cities", () => {
  it("drops stale readings", () => {
    expect(liveTemps(rows, now).map((r) => r.station)).not.toContain("OLD");
  });
  it("finds the hottest and coldest big cities", () => {
    const list = cityTemps(rows, 400, now);
    const p = extremePair(list)!;
    expect(p.hot.name).toBe("Miami");
    expect(p.cold.name).toBe("Fargo");
    expect(p.hot.f - p.cold.f).toBe(96);
  });
  it("reads one city by name", () => {
    expect(oneCity(rows, "Fargo, ND", now)?.f).toBe(-12);
    expect(oneCity(rows, "Atlantis", now)).toBeNull();
  });
  it("needs two different readings", () => {
    expect(extremePair([])).toBeNull();
  });
});
