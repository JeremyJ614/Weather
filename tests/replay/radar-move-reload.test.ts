// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RadarLayer } from "@/features/replay/radar/RadarLayer";

/** A map that is only a view: a zoom, a centre and the box on screen. */
function fakeMap(
  box: { w: number; e: number; n: number; s: number },
  zoom = 6,
) {
  const view = { ...box, zoom };
  return {
    view,
    getZoom: () => view.zoom,
    getBounds: () => ({
      getWest: () => view.w,
      getEast: () => view.e,
      getNorth: () => view.n,
      getSouth: () => view.s,
    }),
    getCenter: () => ({
      lng: (view.w + view.e) / 2,
      lat: (view.n + view.s) / 2,
    }),
    triggerRepaint: () => {},
    on: () => {},
    off: () => {},
  };
}

type Inside = {
  map: unknown;
  lastEpoch: number | null;
  covered: Set<string>;
  coveredZ: number;
  lastLoadAt: number;
  viewTiles: (m: unknown) => {
    z: number;
    capped: { z: number; x: number; y: number }[];
  };
  onMoveEnd: () => void;
  load: (epoch: number) => Promise<unknown>;
};

function armed(map: ReturnType<typeof fakeMap>) {
  const layer = new RadarLayer();
  const inside = layer as unknown as Inside;
  inside.map = map;
  inside.lastEpoch = 1_700_000_000;
  const { z, capped } = inside.viewTiles(map);
  inside.covered = new Set(capped.map(({ x, y }) => `${z}/${x}/${y}`));
  inside.coveredZ = z;
  inside.lastLoadAt = performance.now();
  const load = vi.fn(async () => ({ tiles: 0, withData: 0 }));
  inside.load = load;
  return { layer, inside, load };
}

describe("radar tiles and the camera (Z4 c05)", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("a still map refetches after a move, as before", () => {
    const map = fakeMap({ w: -98, e: -97, n: 47, s: 46 });
    const { inside, load } = armed(map);
    map.view.w += 3;
    map.view.e += 3;
    inside.onMoveEnd();
    vi.advanceTimersByTime(500);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("a playing map whose view is still covered does not refetch", () => {
    const map = fakeMap({ w: -98, e: -97, n: 47, s: 46 });
    const { layer, inside, load } = armed(map);
    layer.setPlaying(true);
    // The follow camera drifts a hair: still the same tiles.
    map.view.w += 0.001;
    map.view.e += 0.001;
    for (let i = 0; i < 30; i += 1) inside.onMoveEnd();
    vi.advanceTimersByTime(10_000);
    expect(load).not.toHaveBeenCalled();
  });

  it("a playing map that leaves the loaded tiles fetches, but not more than every few seconds", () => {
    const map = fakeMap({ w: -98, e: -97, n: 47, s: 46 });
    const { layer, inside, load } = armed(map);
    layer.setPlaying(true);
    map.view.w += 4;
    map.view.e += 4;
    inside.onMoveEnd();
    vi.advanceTimersByTime(1_000);
    expect(load).not.toHaveBeenCalled();
    vi.advanceTimersByTime(4_000);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("pausing on a view the tiles do not reach fetches for it", () => {
    const map = fakeMap({ w: -98, e: -97, n: 47, s: 46 });
    const { layer, load } = armed(map);
    layer.setPlaying(true);
    map.view.w += 4;
    map.view.e += 4;
    layer.setPlaying(false);
    vi.advanceTimersByTime(500);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("pausing on a covered view fetches nothing", () => {
    const map = fakeMap({ w: -98, e: -97, n: 47, s: 46 });
    const { layer, load } = armed(map);
    layer.setPlaying(true);
    layer.setPlaying(false);
    vi.advanceTimersByTime(5_000);
    expect(load).not.toHaveBeenCalled();
  });
});
