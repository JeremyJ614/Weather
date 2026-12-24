import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import DayPick from "@/app/admin/social/DayPick";

const LIST = {
  days: [
    ["2026-12-14", 2, 0, 70],
    ["2026-12-13", 1, 0, 59],
    ["2026-12-11", 2, 1, 30],
  ],
  years: [],
};

afterEach(() => vi.restoreAllMocks());

describe("chase check day picker", () => {
  it("steps between saved days and hands back each day's target count", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-15T13:00:00Z"));
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify(LIST)),
    );
    const pick = vi.fn();
    const { rerender } = render(
      <DayPick list="/api/tv/chase?days=1" value="" pick={pick} />,
    );
    // The automatic day is the latest finished one (14 December has ended by 12Z on the 15th).
    await waitFor(() =>
      expect(screen.getByLabelText("Day")).toHaveValue("2026-12-14"),
    );
    fireEvent.click(screen.getByLabelText("Previous saved day"));
    expect(pick).toHaveBeenLastCalledWith("2026-12-13", 1);
    rerender(
      <DayPick list="/api/tv/chase?days=1" value="2026-12-13" pick={pick} />,
    );
    fireEvent.click(screen.getByLabelText("Previous saved day"));
    // 12 December has no record: the step skips to the 11th.
    expect(pick).toHaveBeenLastCalledWith("2026-12-11", 2);
    // Days without a record are marked and can't be picked.
    expect(screen.getByRole("button", { name: /^S\s*12/ })).toBeDisabled();
    fireEvent.click(screen.getByText("Latest finished day"));
    expect(pick).toHaveBeenLastCalledWith("auto", 2);
    vi.useRealTimers();
  });

  it("marks a day the outlook retargeted", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-25T13:00:00Z"));
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          days: [
            ["2026-12-23", 2, 0, 69, 1],
            ["2026-12-22", 2, 0, 73, 0],
            ["2026-12-20", 2, 0, 50, 3],
          ],
          years: [],
        }),
      ),
    );
    render(
      <DayPick list="/api/tv/chase?days=1&v=2" value="" pick={() => {}} />,
    );
    await waitFor(() =>
      expect(screen.getByLabelText("Day")).toHaveValue("2026-12-23"),
    );
    expect(screen.getByText(/score 69 .* · 1 retarget$/)).toBeInTheDocument();
    expect(screen.getByTitle(/score 50, 3 retargets/)).toBeInTheDocument();
    expect(screen.getByTitle(/score 73$/)).toBeInTheDocument();
    vi.useRealTimers();
  });

  it("says so when the list does not answer", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response("", { status: 502 }),
    );
    render(<DayPick list="/x" value="" pick={() => {}} />);
    await waitFor(() =>
      expect(screen.getByText(/aren.t answering/)).toBeInTheDocument(),
    );
  });
});
