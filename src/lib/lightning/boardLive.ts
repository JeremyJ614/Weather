import "server-only";
import { PLACES } from "@/lib/geo/places.data";
import { nearestPlace, parsePlaces } from "@/lib/geo/search";
import { frame, frameTimes } from "./data";
import { pool2, sparse } from "./loop";
import { H, peakGrid, tally, W, type Board } from "./board";

export type LiveBoard = Board & {
  wildPlace: string | null;
  box: [number, number, number, number];
  heat: { w: number; h: number; c: number[] };
};
const BOX: [number, number, number, number] = [-125, 24, -66, 50];

/** The last few hours of frames (nowCOAST keeps about four), ranked. */
export async function liveBoard(): Promise<LiveBoard | null> {
  const times = await frameTimes();
  const frames = (
    await Promise.all(
      times.map(async (t) => {
        const cls = await frame(t, BOX, W, H).catch(() => null);
        return cls ? { t, cls } : null;
      }),
    )
  ).filter((f) => f !== null);
  const board = tally(frames);
  if (!board) return null;
  const small = pool2(peakGrid(frames), W, H);
  const town = board.wild
    ? nearestPlace(parsePlaces(PLACES), board.wild.lat, board.wild.lon, 5000)
    : null;
  return {
    ...board,
    wildPlace: town
      ? town.miles < 8
        ? `${town.hit.name}, ${town.hit.st}`
        : `${Math.round(town.miles)} miles from ${town.hit.name}, ${town.hit.st}`
      : null,
    box: BOX,
    heat: { w: small.w, h: small.h, c: sparse(small.cls) },
  };
}
