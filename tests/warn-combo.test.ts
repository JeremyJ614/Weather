import { describe, expect, it } from "vitest";
import { cleanSpec } from "@/lib/social/jobs";
import { renderArgs } from "@/app/tv-render/args";
import {
  asKinds,
  comboTitle,
  tally,
  type WarnKind,
} from "@/lib/warnings/combo";

const ev = (ks: WarnKind[]) => ks.map((k) => ({ k }));

describe("combined warning counter", () => {
  it("reads the picked kinds in a fixed order, else the single kind", () => {
    expect(asKinds("FF,TO")).toEqual(["TO", "FF"]);
    expect(asKinds("sv")).toEqual(["SV"]);
    expect(asKinds("TO,SV,FF")).toEqual(["TO", "SV", "FF"]);
    expect(asKinds("", "FF")).toEqual(["FF"]);
    expect(asKinds("XX")).toEqual(["TO"]);
    expect(asKinds(undefined, "SV")).toEqual(["SV"]);
  });
  it("titles every subset", () => {
    expect(comboTitle(["TO", "SV", "FF"])).toBe("Every Warning");
    expect(comboTitle(["TO", "SV"])).toBe(
      "Tornado + Severe Thunderstorm Warnings",
    );
    expect(comboTitle(["SV", "FF"])).toBe(
      "Severe Thunderstorm + Flash Flood Warnings",
    );
    expect(comboTitle(["FF"])).toBe("Flash Flood Warnings");
  });
  it("counts each kind so far for every subset", () => {
    const list = ev(["SV", "TO", "SV", "FF", "SV", "TO"]);
    expect(tally(list)).toEqual({ TO: 2, SV: 3, FF: 1 });
    expect(tally(list, 3)).toEqual({ TO: 1, SV: 2, FF: 0 });
    expect(tally(list, 0)).toEqual({ TO: 0, SV: 0, FF: 0 });
    expect(tally(list, 99)).toEqual({ TO: 2, SV: 3, FF: 1 });
    const two = list.filter((e) => e.k !== "FF");
    expect(tally(two)).toEqual({ TO: 2, SV: 3, FF: 0 });
  });
  it("keeps the picked kinds through a saved job and the server render", () => {
    const src = `/tv?${new URLSearchParams({ scene: "vid-warn-combo", clean: "1", fit: "facebook", "o.kinds": "TO,FF" })}`;
    const spec = cleanSpec(
      {
        scene: "vid-warn-combo",
        src,
        fit: "facebook",
        kind: "video",
        max: false,
        secs: 20,
        brand: true,
        style: null,
        view: null,
        label: "Every warning",
      },
      (s) => s === "vid-warn-combo",
    );
    expect(spec && "spec" in spec ? spec.spec.src : null).toBe(src);
    const a = renderArgs(`?${new URLSearchParams({ src })}`);
    expect(a?.src).toBe(src);
    expect(new URLSearchParams(a!.src.split("?")[1]).get("o.kinds")).toBe(
      "TO,FF",
    );
  });
});
