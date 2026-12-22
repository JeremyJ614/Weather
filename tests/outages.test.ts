import { describe, expect, it } from "vitest";
import fixture from "./fixtures/odin-county.json";
import {
  adaptOdin,
  bandOf,
  ertOf,
  odinGaps,
  utilityName,
  utilityRows,
  type OdinRow,
  type UtilityFile,
} from "@/lib/hazards/outages";

/** Contract test (bug 308): the real ODIN open data row shape, trimmed. A change at the source
 * should break CI here, not the outage page. */
const rows = (fixture as { features: OdinRow[] }).features;
const fill = (k: string, d: string) => `${k}|${d}`;

describe("ODIN county feed adapter", () => {
  it("keeps the fields the adapter reads", () => {
    for (const r of rows) {
      expect(r.geometry?.type).toBe("MultiPolygon");
      expect(typeof r.properties.metersaffected).toBe("number");
      expect(r.properties.communitydescriptor).toMatch(/^\d{5}$/);
      expect(r.properties.name).toMatch(/,\d+$/);
    }
  });

  it("sums every utility row into one area per county", () => {
    const res = adaptOdin(rows, fill);
    expect(res.features).toHaveLength(3);
    const la = res.features.find((f) => f.properties.id === "06037")!;
    expect(la.properties.out).toBe(1 + 1980 + 22);
    expect(la.properties.name).toBe("Los Angeles County, California");
    expect(res.total).toBe(1 + 1980 + 22 + 60 + 1);
    expect(res.reporting).toBe(2);
    const u = JSON.parse(la.properties.utilities);
    expect(u).toHaveLength(1);
    expect(u[0].name).toBe("Southern California Edison Co");
    expect(u[0].ert).toBe("2026-12-08T22:30:00Z");
    expect(u[0].cause).toBe("Equipment Problems");
  });

  it("colors by band and draws the worst last", () => {
    const res = adaptOdin(rows, fill);
    const last = res.features.at(-1)!;
    expect(last.properties.id).toBe("06037");
    expect(last.properties.fill).toBe("outage:1k|#ff7a3d");
    expect(bandOf(60).key).toBe("1");
    expect(bandOf(50000).key).toBe("50k");
  });

  it("never counts rows with nobody out or no outline", () => {
    const res = adaptOdin(
      [
        {
          geometry: null,
          properties: { metersaffected: 50, communitydescriptor: "1" },
        },
        {
          geometry: { type: "Polygon", coordinates: [] },
          properties: { metersaffected: 0, communitydescriptor: "2" },
        },
      ],
      fill,
    );
    expect(res.features).toHaveLength(0);
    expect(res.total).toBe(0);
  });

  it("reads names and restoration times defensively", () => {
    expect(utilityName("NATIONAL GRID,13573")).toBe("National Grid");
    expect(utilityName("Duke Energy Carolinas, LLC,5416")).toBe(
      "Duke Energy Carolinas, LLC",
    );
    expect(utilityName(null)).toBe("Utility");
    expect(ertOf('{"ert": "2026-12-09T02:00:00Z"}')).toBe(
      "2026-12-09T02:00:00Z",
    );
    expect(ertOf("not json")).toBeNull();
    expect(ertOf('{"ert": "soon"}')).toBeNull();
  });
});

describe("the utilities' own file (bug 453)", () => {
  const square = {
    type: "MultiPolygon",
    coordinates: [
      [
        [
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 0],
        ],
      ],
    ],
  };
  const file: UtilityFile = {
    built: "2026-12-22T07:00:00Z",
    utilities: [],
    missing: [],
    counties: { "53033": ["King", "WA"], "13121": ["Fulton", "GA"] },
    rows: [
      ["53033", "Puget Sound Energy", 9000, null, null],
      ["53033", "Seattle City Light", 1000, null, null],
      ["13121", "Georgia Power", 200, 10000, "2026-12-22T09:00:00Z"],
    ],
    geo: { "53033": square, "13121": square },
  };

  it("sums utilities per county and only gives a share when customers served are known", () => {
    const res = adaptOdin(utilityRows(file), fill);
    const [ga, wa] = res.features.map((f) => f.properties);
    expect(wa).toMatchObject({
      name: "King County, WA",
      out: 10000,
      served: 0,
    });
    expect(ga).toMatchObject({ out: 200, served: 10000 });
    expect(JSON.parse(ga.utilities)[0].ert).toBe("2026-12-22T09:00:00Z");
    expect(res.total).toBe(10200);
  });

  it("lets ODIN add only counties the file doesn't cover", () => {
    const odin = ["53033", "48201"].map((id) => ({
      geometry: square,
      properties: { communitydescriptor: id, metersaffected: 5, name: "X" },
    }));
    expect(
      odinGaps(odin, file).map((r) => r.properties.communitydescriptor),
    ).toEqual(["48201"]);
  });
});
