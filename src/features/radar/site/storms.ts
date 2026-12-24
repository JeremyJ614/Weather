import {
  STORM_FEED,
  milesTo,
  readStorms,
  type Storm,
  type StormFeed,
} from "@/lib/radar/storms";

let read: { at: number; list: Promise<Storm[]> } | null = null;
/** Every storm the radars are following, read at most every three minutes. */
const storms = () => {
  if (!read || Date.now() - read.at > 180_000) {
    const list = fetch(STORM_FEED)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("no storms"))))
      .then((f: StormFeed) => readStorms(f, Date.now()));
    read = { at: Date.now(), list };
    list.catch(() => (read = null));
  }
  return read.list;
};

/** The storm most worth a look right now. */
export const busiest = async () => (await storms())[0] ?? null;

/** The storms of a past moment, for the time machine. */
const stormsAt = (when: number) =>
  fetch(`${STORM_FEED}?valid=${new Date(when).toISOString().slice(0, 19)}Z`)
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error("no storms"))))
    .then((f: StormFeed) => readStorms(f, when));

/** How the storms around a radar are moving, m/s east and north: the middle of them all. */
export async function motionNear(
  at: { lat: number; lon: number },
  when = 0,
): Promise<[number, number] | null> {
  const near = (await (when ? stormsAt(when) : storms()))
    .filter((s) => !s.guess && s.mph > 0 && milesTo(at, s) < 150)
    .map((s) => {
      const v = s.mph / 2.236936;
      const a = (s.to * Math.PI) / 180;
      return [v * Math.sin(a), v * Math.cos(a)];
    });
  if (near.length < 2) return null;
  const mid = (i: number) => {
    const l = near.map((x) => x[i]).sort((a, b) => a - b);
    return l[l.length >> 1];
  };
  return [mid(0), mid(1)];
}
