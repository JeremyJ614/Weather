import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import MultiPick from "@/app/admin/social/MultiPick";

const CHOICES: [string, string][] = [
  ["TO", "Tornado"],
  ["SV", "Severe thunderstorm"],
  ["FF", "Flash flood"],
];

describe("multi option checkbox group", () => {
  it("adds and removes a kind, keeping the fixed order", () => {
    const pick = vi.fn();
    const { rerender } = render(
      <MultiPick
        label="Which warnings"
        choices={CHOICES}
        value="TO,FF"
        pick={pick}
      />,
    );
    fireEvent.click(screen.getByLabelText("Severe thunderstorm"));
    expect(pick).toHaveBeenLastCalledWith("TO,SV,FF");
    fireEvent.click(screen.getByLabelText("Tornado"));
    expect(pick).toHaveBeenLastCalledWith("FF");
    rerender(
      <MultiPick
        label="Which warnings"
        choices={CHOICES}
        value="FF"
        pick={pick}
      />,
    );
    const last = screen.getByLabelText("Flash flood") as HTMLInputElement;
    expect(last.checked).toBe(true);
    expect(last.disabled).toBe(true);
    expect(screen.getByRole("group", { name: "Which warnings" })).toBeTruthy();
  });
});
