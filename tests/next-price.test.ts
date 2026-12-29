import { afterEach, describe, expect, it, vi } from "vitest";
import { nextPrice } from "@/lib/billing/stripe";

vi.mock("server-only", () => ({}));
const sent: { url: string; body: string }[] = [];
const answer = (fail?: string) =>
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, o: RequestInit) => {
      sent.push({ url, body: decodeURIComponent(String(o.body)) });
      return fail && url.endsWith("/coupons")
        ? Response.json({ error: { message: fail } }, { status: 400 })
        : Response.json({ id: "ok" });
    }),
  );
afterEach(() => {
  sent.length = 0;
  vi.unstubAllGlobals();
});

describe("a promised discount on a later month", () => {
  it("goes on the plan when the month before is paid, and the rest waits its turn", async () => {
    answer();
    await nextPrice("sub_1", "74,30", "in_1");
    expect(sent[0].body).toContain("amount_off=74");
    expect(sent[1].url).toMatch(/subscriptions\/sub_1$/);
    expect(sent[1].body).toContain("metadata[later]=30");
    expect(sent[1].body).toContain("discounts[0][coupon]=sswx-next-in_1");
  });
  it("carries on when Stripe sends the same event again", async () => {
    answer("Coupon already exists.");
    await nextPrice("sub_1", "74", "in_1");
    expect(sent[1].body).toContain("metadata[later]=done");
  });
  it("asks Stripe to try again when it really failed", async () => {
    answer("Stripe is down");
    await expect(nextPrice("sub_1", "74", "in_1")).rejects.toThrow("down");
  });
});
