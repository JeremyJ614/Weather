import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";

vi.mock("next/navigation", () => ({ usePathname: () => location.pathname }));

const NOW = Date.UTC(2026, 11, 24, 20, 45);
const at = (min: number) => NOW + min * 60_000;

describe("a source that isn't answering", () => {
  beforeEach(() => {
    vi.resetModules();
    localStorage.clear();
    vi.useFakeTimers({ now: NOW });
  });

  it("remembers since when, and forgets it at the next good answer", async () => {
    const { missing, noteAnswer } = await import("@/lib/client/answers");
    const url = location.origin + "/api/aurora?x=1";
    noteAnswer(url, 200, at(-30));
    noteAnswer(url, 502, at(-4));
    noteAnswer(url, 502, at(-1));
    expect(missing("/api/aurora", NOW)).toEqual({
      ok: at(-30),
      bad: at(-4),
      seen: at(-1),
      url: "/api/aurora?x=1",
    });
    expect(missing("/api/warnings", NOW)).toBeNull();
    // Someone else's address, and a browser that won't say how it went.
    noteAnswer("https://example.com/api/aurora", 200, NOW);
    noteAnswer(url, 0, NOW);
    expect(missing(undefined, NOW)?.bad).toBe(at(-4));
    noteAnswer(url, 200, NOW);
    expect(missing(undefined, NOW)).toBeNull();
  });

  it("says who is down, and Try now starts the page's parts over", async () => {
    const { noteAnswer } = await import("@/lib/client/answers");
    const { DownCard: Down } = await import("@/features/down/DownCard");
    const { Again } = await import("@/features/down/Again");
    noteAnswer(location.origin + "/api/aurora", 503, at(-4));
    noteAnswer(location.origin + "/api/aurora", 503, NOW);
    let started = 0;
    const Part = () => {
      // Counted once per start, not per redraw.
      void act;
      return <Down who="The aurora feed" note="No oval to draw." />;
    };
    const Count = () => {
      started++;
      return <Part />;
    };
    render(
      <Again>
        <Count />
      </Again>,
    );
    await act(() => vi.advanceTimersByTimeAsync(100));
    expect(screen.getByText("The aurora feed isn't answering")).toBeTruthy();
    expect(screen.getByText("No oval to draw.")).toBeTruthy();
    expect(screen.getByText(/^Quiet since/)).toBeTruthy();
    expect(screen.queryByText(/copy$/)).toBeNull();
    const before = started;
    fireEvent.click(screen.getByRole("button", { name: /Try now/ }));
    expect(started).toBeGreaterThan(before);
  });
});
