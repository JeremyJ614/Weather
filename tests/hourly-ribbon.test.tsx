// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { highColor } from "@/lib/map/highs";

vi.mock("@/components/charts/InfoScrub", () => ({ InfoScrub: () => null }));
import { HourlyChart } from "@/features/dashboard/HourlyChart";

const hour = (i: number, temp: number) =>
  ({
    start: new Date(Date.UTC(2026, 11, 15, 12 + i)).toISOString(),
    temp,
    pop: 0,
  }) as never;

describe("temperature ribbon", () => {
  it("paints a gradient stop for every hour in the color of that temperature", () => {
    const temps = [28, 33, 41, 52, 64, 75, 83, 91];
    const html = renderToStaticMarkup(
      <HourlyChart hours={temps.map((t, i) => hour(i, t))} timeZone="UTC" />,
    );
    const stops = [
      ...html.matchAll(/<stop offset="([\d.]+)" stop-color="(#[0-9a-f]{6})"/gi),
    ];
    // The line gradient has one stop per hour; the fill gradient's two stops use var(--accent).
    expect(stops).toHaveLength(temps.length);
    temps.forEach((t, i) =>
      expect(stops[i][2].toLowerCase()).toBe(highColor(t).toLowerCase()),
    );
    expect(html).toContain('id="hc-glow"');
  });
});
