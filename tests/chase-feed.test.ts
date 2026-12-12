import { describe, expect, it } from "vitest";
import {
  feedComplete,
  countSpcRows,
  spcReportCount,
} from "@/lib/chase/feedCheck";
import { retrying } from "@/lib/chase/retry";

const CSV = `Time,F_Scale,Location,County,State,Lat,Lon,Comments
1949,UNK,Vashti,Clay,TX,33.55,-98.04,(OUN)
2200,UNK,1 SSE Apple,Choctaw,OK,34.12,-95.41,A tornado uprooted trees, a home. (TSA)
Time,Size,Location,County,State,Lat,Lon,Comments
1853,100,2 N Town,Cook,TX,33.0,-98.0,Quarter size hail (FWD)
Time,Speed,Location,County,State,Lat,Lon,Comments
0015,UNK,Place,Lee,AL,32.0,-85.0,Tree down (BMX)
`;

describe("storm report feed check", () => {
  it("counts SPC's rows and skips each section header", () => {
    expect(countSpcRows(CSV)).toBe(4);
    expect(countSpcRows("")).toBe(0);
  });

  it("reads SPC's count for a day and returns null when SPC can't be read", async () => {
    const ok = (async (url: string) => {
      expect(url).toContain("/260428_rpts.csv");
      return new Response(CSV);
    }) as unknown as typeof fetch;
    expect(await spcReportCount("2026-04-28", ok)).toBe(4);
    const down = (async () =>
      new Response("", { status: 503 })) as unknown as typeof fetch;
    expect(await spcReportCount("2026-04-28", down)).toBeNull();
    const boom = (async () => {
      throw new Error("offline");
    }) as unknown as typeof fetch;
    expect(await spcReportCount("2026-04-28", boom)).toBeNull();
  });

  const rep = (kind: "hail" | "wind" | "tornado" | "rain", type = "X") =>
    ({ kind, type }) as never;
  it("fails a feed that holds far fewer reports than SPC's list", () => {
    const few = Array.from({ length: 20 }, () => rep("hail", "HAIL"));
    expect(feedComplete(few, 200).ok).toBe(false);
    const full = Array.from({ length: 150 }, () => rep("hail", "HAIL"));
    expect(feedComplete(full, 200).ok).toBe(true);
  });

  it("does not count rain or non-thunderstorm wind, and never blocks without a comparison", () => {
    const mixed = [
      ...Array.from({ length: 100 }, () => rep("rain", "RAIN")),
      ...Array.from({ length: 100 }, () => rep("wind", "NON-TSTM WND GST")),
    ];
    expect(feedComplete(mixed, 100).iem).toBe(0);
    expect(feedComplete(mixed, 100).ok).toBe(false);
    expect(feedComplete([], null).ok).toBe(true);
    expect(feedComplete([], 8).ok).toBe(true);
  });
});

describe("retrying", () => {
  it("returns the second try", async () => {
    let n = 0;
    const v = await retrying(
      async () => {
        if (++n < 2) throw new Error("SPC 503");
        return "ok";
      },
      "SPC's Day 1 cat outlook",
      0,
    );
    expect(v).toBe("ok");
    expect(n).toBe(2);
  });

  it("stops with what failed instead of returning an empty answer", async () => {
    await expect(
      retrying(
        async () => {
          throw new Error("SPC 503");
        },
        "SPC's Day 1 cat outlook",
        0,
      ),
    ).rejects.toThrow(
      /SPC's Day 1 cat outlook did not load \(SPC 503\), so no plan was made/,
    );
  });
});
