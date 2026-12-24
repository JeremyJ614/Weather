import { pictureUrlFor } from "./sat";
import { mosaicReel } from "@/features/radar/glide/reels";
import { putTogether, wayBetween } from "@/features/radar/glide/helper";
import type { Raster } from "@/features/radar/glide/GlideLayer";
import { tilesOf, type Cover } from "@/lib/radar/glide";
import type { Flow } from "@/lib/targetfilm/flow";
import type { Box } from "../map/camera";
import { readField, readTypes } from "../map/hire";
import type { TypeSheet } from "../map/relief";
import { hrrr, hrrrFile, hold, satTimes, started } from "./feeds";

/** How much shorter a degree of longitude is at a height on the web map. */
const narrow = (y: number) => 1 / Math.cosh(Math.PI * (1 - 2 * y));

/** Pictures in motion for the map boards: real ones, and the way everything went between them. */
export type Loop = {
  times: number[];
  sheets: (Raster & { types?: TypeSheet | null })[];
  flows: (Flow | null)[];
};
/** The tiles that cover a box, no more than `most`, sharp enough for `px` dots across it. */
export function coverOf(
  box: Box,
  px: number,
  top: number,
  most: number,
): Cover {
  const w = box[2] - box[0];
  for (
    let z = Math.min(top, Math.max(2, Math.round(Math.log2(px / (256 * w)))));
    ;
    z--
  ) {
    const k = 2 ** z;
    const x = Math.floor(box[0] * k);
    const y = Math.max(0, Math.floor(box[1] * k));
    const nx = Math.floor(box[2] * k) - x + 1;
    const ny = Math.min(k - 1, Math.floor(box[3] * k)) - y + 1;
    if (nx * ny <= most || z <= 2)
      return {
        z,
        x,
        y,
        nx,
        ny,
        box: [x / k, y / k, (x + nx) / k, (y + ny) / k],
      };
  }
}

/** A few jobs at a time, in order, telling how far along they are. */
export async function some<T, R>(
  list: T[],
  at: number,
  work: (t: T, i: number) => Promise<R>,
  told?: (done: number, of: number) => void,
): Promise<(R | null)[]> {
  const out: (R | null)[] = Array(list.length).fill(null);
  let next = 0;
  let done = 0;
  await Promise.all(
    Array.from({ length: Math.min(at, list.length) }, async () => {
      while (next < list.length) {
        const i = next++;
        out[i] = await work(list[i], i).catch(() => null);
        told?.(++done, list.length);
      }
    }),
  );
  return out;
}
async function joined(
  times: number[],
  got: (Raster | null)[],
  most: (gap: number) => number,
): Promise<Loop> {
  const ok = got.flatMap((s, i) => (s ? [{ s, t: times[i] }] : []));
  if (!ok.length) throw new Error("No pictures came back.");
  const flows = await Promise.all(
    ok
      .slice(1)
      .map((b, i) =>
        wayBetween(ok[i].s.cells, b.s.cells, most(b.t - ok[i].t)).catch(
          () => null,
        ),
      ),
  );
  return { times: ok.map((o) => o.t), sheets: ok.map((o) => o.s), flows };
}

/** The national radar mosaic over a box for the last hour, every five minutes. */
export const radarLoop = (
  box: Box,
  minutes = 60,
  told?: (done: number, of: number) => void,
) =>
  hold(`radar${box.map((n) => n.toFixed(5))}${minutes}`, 5, async () => {
    const cover = coverOf(box, 1500, 8, 24);
    const five = 300_000;
    // The newest picture is a few minutes behind the clock.
    const end = Math.floor((Date.now() - 150_000) / five) * five;
    const n = Math.round(minutes / 5);
    const times = Array.from({ length: n + 1 }, (_, i) => end - (n - i) * five);
    const reel = mosaicReel(times);
    const got = await some(times, 3, (_, i) => reel.load(i, cover), told);
    return joined(times, got, (gap) => reel.most(gap, cover));
  });

/** Clouds in true color by day and infrared at night, from NOAA's GOES by way of NASA. */
export const cloudLoop = (
  box: Box,
  frames = 9,
  told?: (done: number, of: number) => void,
) =>
  hold(`cloud${box.map((n) => n.toFixed(5))}${frames}`, 8, async () => {
    const times = (await satTimes()).slice(-frames);
    const cover = coverOf(box, 1300, 7, 20);
    const got = await some(
      times,
      3,
      async (t): Promise<Raster> => ({
        ...(await putTogether({
          urls: tilesOf(cover, pictureUrlFor(t)),
          nx: cover.nx,
          ny: cover.ny,
          kind: "rgba",
        })),
        rgba: true,
        box: cover.box,
      }),
      told,
    );
    // Cloud tops outrun storms: up to 150 mph.
    const km =
      ((cover.box[2] - cover.box[0]) *
        40075 *
        narrow((cover.box[1] + cover.box[3]) / 2)) /
      (cover.nx * 256);
    return joined(
      times.map((t) => Date.parse(t)),
      got,
      (gap) => Math.max(6, ((gap / 3.6e6) * 150 * 1.609) / km),
    );
  });

const FW = 1024;
/** What the HRRR says radar will show, hour by hour, with rain told from snow and ice. */
export const futureLoop = (
  box: Box,
  hours: number,
  told?: (done: number, of: number) => void,
) =>
  hold(`future${box.map((n) => n.toFixed(5))}${hours}`, 20, async () => {
    const run = await hrrr();
    const long = run.cycles.find(
      (c) =>
        [0, 6, 12, 18].includes(+c.slice(8)) &&
        started(c) + 48 * 3600_000 > Date.now() + hours * 3600_000,
    );
    const cycle = hours <= 15 ? run.cycles[0] : (long ?? run.cycles[0]);
    const first = Math.max(
      1,
      Math.floor((Date.now() - started(cycle)) / 3600_000),
    );
    const last = Math.min(first + hours, run.hours.at(-1) ?? 18);
    const fhs = Array.from({ length: last - first + 1 }, (_, i) => first + i);
    const h = Math.round((FW * (box[3] - box[1])) / (box[2] - box[0]));
    let wintry = false;
    const got = await some(
      fhs,
      3,
      async (fh): Promise<Raster & { types?: TypeSheet | null }> => {
        const url = hrrrFile(run, cycle, fh);
        const [f, types] = await Promise.all([
          readField({
            from: [[url, ":REFC:entire atmosphere:"]],
            box,
            w: FW,
            h,
            to: [1, 0],
            range: [-32, 95],
            least: 2,
          }),
          readTypes({
            url,
            box,
            w: 256,
            h: Math.round((256 * h) / FW),
          }).catch(() => null),
        ]);
        const cold = types?.px.some((v) => v > 90);
        wintry ||= !!cold;
        return {
          w: f.w,
          h: f.h,
          px: f.px,
          cells: f.cells,
          box,
          types: types && { w: types.w, h: types.h, px: types.px, box },
        };
      },
      told,
    );
    const times = fhs.map((fh) => started(cycle) + fh * 3600_000);
    const km = ((box[2] - box[0]) * 40075 * narrow((box[1] + box[3]) / 2)) / FW;
    const loop = await joined(
      times,
      got,
      (gap) => ((gap / 3.6e6) * 70 * 1.609) / km,
    );
    return { ...loop, cycle, wintry };
  });
/** Where it is snowing or icing now, to color live radar by. */
export const typesNow = (box: Box) =>
  hold(`types${box.map((n) => n.toFixed(5))}`, 15, async () => {
    const run = await hrrr();
    const cycle = run.cycles[0];
    const fh = Math.max(
      0,
      Math.round((Date.now() - started(cycle)) / 3600_000),
    );
    const h = Math.round((256 * (box[3] - box[1])) / (box[2] - box[0]));
    const t = await readTypes({
      url: hrrrFile(run, cycle, fh),
      box,
      w: 256,
      h,
    });
    return t.px.some((v) => v > 90) ? { ...t, box } : null;
  });

/** The two pictures around a moment of a loop and how far it is between them. */
export function between<T extends Loop>(l: T, time: number) {
  const { times } = l;
  let i = 0;
  while (i < times.length - 1 && times[i + 1] <= time) i++;
  const j = Math.min(times.length - 1, i + 1);
  const k =
    j > i
      ? Math.max(0, Math.min(1, (time - times[i]) / (times[j] - times[i])))
      : 0;
  return {
    a: l.sheets[i],
    b: j > i ? l.sheets[j] : null,
    k,
    flow: l.flows[i] ?? null,
  };
}
