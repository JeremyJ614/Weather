import { N0Q_PALETTE_B64 } from "@/features/replay/radar/palette";
import type { MrmsFile } from "@/lib/radar/mrms";
import type { NoaaMap } from "@/lib/radar/noaa";
import {
  degrees,
  latOf,
  mosaicUrl,
  tilesOf,
  type Cover,
} from "@/lib/radar/glide";
import { DOT_KM, turnSheet, type TurnSheet } from "../site/SweepLayer";
import type { Turn } from "../site/feed";
import type { Raster } from "./GlideLayer";
import type { Reel } from "./Glider";
import { putTogether } from "./helper";

/** What each kind of radar map gives the smooth loop (upgrade 7.3). */

const KM = 1.609344;
/** Miles an hour nothing on radar outruns; clouds high up can. */
const STORM = 85;
const CLOUD = 150;
const wide = (c: Cover) =>
  (c.box[2] - c.box[0]) *
  40075 *
  Math.cos((latOf((c.box[1] + c.box[3]) / 2) * Math.PI) / 180);
const reach = (mph: number, gap: number, km: number) =>
  ((gap / 3.6e6) * mph * KM) / km;

/**
 * Iowa State's colors by measurement. `clean` lets drizzle, dust and birds fade away, as a TV
 * radar does.
 */
export function mosaicInk(clean = false) {
  const bin = atob(N0Q_PALETTE_B64);
  const out = new Uint8Array(1024);
  for (let i = 1; i < 256; i++) {
    for (let q = 0; q < 3; q++) out[i * 4 + q] = bin.charCodeAt(i * 3 + q);
    // From 2 to 12 dBZ (dBZ = -32 + i / 2).
    out[i * 4 + 3] = clean
      ? Math.max(0, Math.min(255, ((i - 68) / 20) * 255))
      : 255;
  }
  return out;
}

/** The national mosaic, from Iowa State's archive: this hour's or any since 2011. */
export const mosaicReel = (times: number[]): Reel<Raster> => ({
  key: "mosaic",
  times,
  top: 8,
  load: async (i, c) => {
    const s = await putTogether({
      urls: tilesOf(c, (z, x, y) => mosaicUrl(times[i], z, x, y)),
      nx: c.nx,
      ny: c.ny,
      kind: "ink",
    });
    return { ...s, box: c.box };
  },
  most: (gap, c) => reach(STORM, gap, wide(c) / (c.nx * 256)),
});

/** Ready-made pictures by the tile (SSEC RealEarth). */
export const pictureReel = (
  key: string,
  times: number[],
  url: (i: number, z: number, x: number, y: number) => string,
  clouds: boolean,
): Reel<Raster> => ({
  key,
  times,
  top: 7,
  load: async (i, c) => {
    const s = await putTogether({
      urls: tilesOf(c, (z, x, y) => url(i, z, x, y)),
      nx: c.nx,
      ny: c.ny,
      kind: "rgba",
    });
    return { ...s, box: c.box, rgba: true };
  },
  most: (gap, c) => reach(clouds ? CLOUD : STORM, gap, wide(c) / (c.nx * 256)),
});

const dots = (c: Cover) => Math.min(960, c.nx * 256);
/** One of NOAA's own maps, read from its files on this device. */
export const noaaReel = (m: NoaaMap, files: MrmsFile[]): Reel<Raster> => ({
  key: `noaa-${m.dir}`,
  times: files.map((f) => Date.parse(f.valid)),
  top: 8,
  load: async (i, c) => {
    const { readRaw } = await import("@/features/models/frames");
    const s = await readRaw({
      mrms: files[i].key,
      want: m.want,
      times: m.times,
      scale: { levels: m.levels },
      box: degrees(c),
      width: dots(c),
    });
    return { ...s, box: c.box };
  },
  most: (gap, c) => reach(STORM, gap, wide(c) / dots(c)),
});

/** One radar's own turns: here already (live), or read from the archive as they're needed. */
export const turnReel = (
  key: string,
  times: number[],
  turn: (i: number) => Turn | Promise<Turn>,
): Reel<TurnSheet> => ({
  key,
  times,
  top: 0,
  load: async (i) => turnSheet(await turn(i)),
  most: (gap) => reach(STORM, gap, DOT_KM),
});
