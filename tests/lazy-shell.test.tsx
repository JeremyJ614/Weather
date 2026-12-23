import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GateCard } from "@/features/account/GateCard";
import { NoticeStack } from "@/features/notify/NoticeStack";
import { ADMIN_GROUP } from "@/features/menus/adminGroup";
import { ADMIN_SECTIONS } from "@/lib/admin/sections";
import { MAP_GROUPS } from "@/features/map/styles/groups";
import { MAP_DEFS } from "@/features/map/styles/palette";

afterEach(cleanup);

/** Parts of the shell that load only when they are due (they used to be in every page). */
describe("parts that load on their own", () => {
  it("shows up to three notices and hands back the one closed", () => {
    const onClose = vi.fn();
    const n = (id: string, level: "info" | "warning" | "alert") => ({
      id,
      level,
      title: `Notice ${id}`,
      body: "",
    });
    render(
      <NoticeStack
        list={
          [
            n("1", "info"),
            n("2", "warning"),
            n("3", "alert"),
            n("4", "info"),
          ] as never
        }
        onClose={onClose}
      />,
    );
    expect(screen.getAllByRole("status")).toHaveLength(3);
    fireEvent.click(screen.getAllByRole("button", { name: "Close" })[1]);
    expect(onClose).toHaveBeenCalledWith("2");
  });

  it("names the members' page asked for and leaves the page scrolling after", () => {
    const close = vi.fn();
    const { unmount } = render(
      <GateCard want="/winter-center" close={close} />,
    );
    expect(screen.getByText(/for members/)).toBeTruthy();
    expect(document.body.style.overflow).toBe("hidden");
    fireEvent.click(screen.getByRole("button", { name: "Sign Up" }));
    expect(close).toHaveBeenCalledWith("/signup?next=%2Fwinter-center");
    unmount();
    expect(document.body.style.overflow).toBe("");
  });

  it("lists every built admin page in the shortcuts", () => {
    expect(ADMIN_GROUP.pages.map((p) => p.slug)).toEqual([
      "admin",
      ...ADMIN_SECTIONS.flatMap((s) => (s.href ? [s.href.slice(1)] : [])),
    ]);
  });

  it("gives every basemap color in the editor a built-in value, and none without a name", () => {
    const named = MAP_GROUPS.flatMap((g) => g.entries);
    for (const e of named) expect(e.def, e.key).toMatch(/^#[0-9a-f]{6}$/i);
    expect(named.map((e) => e.key).sort()).toEqual(
      Object.keys(MAP_DEFS).sort(),
    );
  });
});
