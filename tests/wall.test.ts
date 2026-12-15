import { describe, expect, it } from "vitest";
import {
  buildWall,
  groupOf,
  initials,
  starOf,
  type MemberRow,
} from "@/lib/social/wall";

const now = Date.parse("2026-12-15T12:00:00Z");
const day = 86_400_000;
const m = (o: Partial<MemberRow> = {}): MemberRow => ({
  first: "Jane",
  last: "Doe",
  nickname: null,
  useNickname: false,
  show: false,
  plan: "free",
  at: new Date(now - 2 * day).toISOString(),
  ...o,
});

describe("supporter wall", () => {
  it("shows initials unless the member opted in", () => {
    expect(starOf(m(), now)).toMatchObject({ label: "J.D.", named: false });
    expect(starOf(m({ show: true }), now)).toMatchObject({
      label: "Jane",
      named: true,
    });
  });
  it("uses the nickname only when the member chose to", () => {
    const a = m({ show: true, nickname: "Stormy", useNickname: true });
    expect(starOf(a, now).label).toBe("Stormy");
    expect(starOf(m({ show: true, nickname: "Stormy" }), now).label).toBe(
      "Jane",
    );
  });
  it("never lets a last name or more than two letters out of a hidden member", () => {
    const s = starOf(
      m({ first: "Maximilian", last: "Featherstonehaugh" }),
      now,
    );
    expect(s.label).toBe("M.F.");
    expect(JSON.stringify(s)).not.toMatch(/Featherstone|Maximilian/);
    expect(initials("", "")).toBe("·");
    expect(initials("ana", "")).toBe("A.");
  });
  it("puts members in their plan's constellation", () => {
    expect(groupOf("vip")).toBe("vip");
    expect(groupOf("chasers")).toBe("chasers");
    expect(groupOf("nonsense")).toBe("free");
    expect(groupOf("donors")).toBe("free");
  });
  it("marks this week fresh and puts it first, then named, then the newest", () => {
    const w = buildWall(
      [
        m({ first: "Old", at: new Date(now - 30 * day).toISOString() }),
        m({
          first: "Named",
          show: true,
          at: new Date(now - 20 * day).toISOString(),
        }),
        m({ first: "New", at: new Date(now - day).toISOString() }),
      ],
      [{ name: "Kind Donor", at: new Date(now - 3 * day).toISOString() }],
      now,
    );
    expect(w.total).toBe(3);
    expect(w.week).toBe(1);
    expect(w.stars.map((s) => s.label)).toEqual(
      ["Kind Donor", "N.D.".replace("N.D.", "N.D."), "Named", "O.D."]
        .slice(0, 0)
        .concat(["Kind Donor", "N.D.", "Named", "O.D."])
        .slice(0, 4)
        .map((x) => x),
    );
  });
  it("counts each constellation and what the cap leaves out", () => {
    const rows = Array.from({ length: 12 }, (_, i) =>
      m({ plan: i < 4 ? "vip" : "free" }),
    );
    const w = buildWall(rows, [], now, 5);
    expect(w.stars).toHaveLength(5);
    expect(w.more).toBe(7);
    expect(w.byGroup.vip).toBe(4);
    expect(w.byGroup.free).toBe(8);
    expect(w.byGroup.donors).toBe(0);
  });
});

import { JOIN_QR } from "@/lib/social/qr";

describe("join QR", () => {
  it("is a 29 by 29 code with the three finder squares", () => {
    expect(JOIN_QR).toHaveLength(29);
    JOIN_QR.forEach((r) => expect(r).toBeLessThan(2 ** 29));
    const bit = (x: number, y: number) => (JOIN_QR[y] >> (28 - x)) & 1;
    for (const [ox, oy] of [
      [0, 0],
      [22, 0],
      [0, 22],
    ]) {
      for (let i = 0; i < 7; i++) {
        expect(bit(ox + i, oy)).toBe(1);
        expect(bit(ox, oy + i)).toBe(1);
        expect(bit(ox + 6, oy + i)).toBe(1);
        expect(bit(ox + i, oy + 6)).toBe(1);
      }
      expect(bit(ox + 3, oy + 3)).toBe(1);
      expect(bit(ox + 1, oy + 1)).toBe(0);
    }
  });
});
