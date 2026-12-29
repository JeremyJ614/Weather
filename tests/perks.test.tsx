import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { passValid, signPass } from "@/lib/billing/pass";
import {
  activePromos,
  cleanBilling,
  dealFor,
  DEFAULT_BILLING,
  perkOn,
  thenText,
  type Choice,
} from "@/lib/billing/plans";
import { laterOff } from "@/lib/billing/stripe";

vi.mock("server-only", () => ({}));
vi.mock("@/app/join/actions", () => ({
  askResponder: vi.fn(async () => ({})),
  buyDayPass: vi.fn(async () => ({})),
  startTrial: vi.fn(async () => ({})),
}));

describe("Storm Day Pass cookie", () => {
  it("accepts its own signature until it runs out", async () => {
    const until = 2_000_000;
    const v = await signPass("u1", until, "k");
    expect(await passValid(v!, "u1", until - 1, "k")).toBe(true);
    expect(await passValid(v!, "u1", until, "k")).toBe(false);
  });
  it("refuses another member, a tampered time or another key", async () => {
    const v = (await signPass("u1", 2_000_000, "k"))!;
    expect(await passValid(v, "u2", 1, "k")).toBe(false);
    expect(await passValid(v.replace("2000000", "9000000"), "u1", 1, "k")).toBe(
      false,
    );
    expect(await passValid(v, "u1", 1, "other")).toBe(false);
    expect(await signPass("u1", 1, "")).toBeNull();
  });
});

describe("post-launch offers", () => {
  it("start off, switch on from saved pricing, and never count as a plan's promotion", () => {
    const off = cleanBilling(null, new Set());
    expect(perkOn(off, "trial", "2026-11-15")).toBe(false);
    const on = cleanBilling(
      {
        promos: [
          { id: "trial", on: true },
          { id: "founder", on: true, firstN: 50 },
        ],
      },
      new Set(),
    );
    expect(perkOn(on, "trial", "2026-11-15")).toBe(true);
    expect(on.promos.find((p) => p.id === "founder")?.firstN).toBe(50);
    expect(activePromos(on, {}, "2026-11-15").some((p) => p.kind)).toBe(false);
  });

  it("show each switched-on offer on the Join page", async () => {
    const { Perks } = await import("@/app/join/Perks");
    render(
      <Perks
        d={{
          signedIn: true,
          founder: { left: 37, of: 100 },
          trial: { eligible: true, days: 7, price: 499 },
          dayPass: {
            price: 99,
            hours: 24,
            until: null,
            active: false,
            credit: 0,
          },
          responder: { pct: 30, status: "none" },
          justBought: false,
        }}
      />,
    );
    // Every offer is a ticket that can be read and taken without opening anything first.
    expect(screen.getByText("4 offers today")).toBeTruthy();
    for (const inside of [
      "37 of 100 left",
      "Start my free week",
      "Get a Day Pass · $0.99",
    ])
      expect(screen.getByText(inside)).toBeTruthy();
    expect(screen.queryByText("Ask for the discount")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Get this discount" }));
    expect(screen.getByText("Ask for the discount")).toBeTruthy();
  });
});

describe("the price a new member sees is the price they're charged", () => {
  const basic: Choice = {
    tier: "basic",
    cycle: "month",
    pages: [],
    addons: [],
  };
  const fit = (c: Choice, claims = {}) =>
    activePromos(DEFAULT_BILLING, claims, "2026-12-29", c);

  it("takes the launch offer, a code and a Day Pass off in turn", () => {
    const d = dealFor(
      DEFAULT_BILLING,
      basic,
      [],
      fit(basic, { launch15: 15 }),
      {
        coupon: { code: "STORM", kind: "percent", amount: 50 },
        credit: 10,
      },
    );
    expect(d.first).toEqual([9, 75]);
    expect(d.off.map((o) => o.cents)).toEqual([112, 18, 10]);
    expect(thenText(d.first, d.regular, "month")).toBe(
      "Then $0.75 in month 2, then $1.49 a month.",
    );
  });
  it("gives an approved responder the better of the two", () => {
    const d = dealFor(DEFAULT_BILLING, basic, [], [], { lasting: 30 });
    expect([d.first, d.regular]).toEqual([[104], 104]);
    expect(
      dealFor(DEFAULT_BILLING, basic, [], fit(basic), { lasting: 30 }).first[0],
    ).toBe(0);
  });
  it("carries month 2 on to Stripe, which only takes one discount at checkout", () => {
    expect(laterOff({ cycle: "month", regular: 149, first: [0, 75] })).toEqual([
      74,
    ]);
    expect(laterOff({ cycle: "year", regular: 1399, first: [1200] })).toEqual(
      [],
    );
  });
});
