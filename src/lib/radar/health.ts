/**
 * Radar feed health, shared by every page that draws radar (Live Radar, the homepage Panorama,
 * the Weather Center TV, Satellite Studio). A1, 2026-12-08: radar used to depend on one host
 * (IEM for the national mosaic, SSEC RealEarth for the rest) with nothing to notice or route
 * around an outage, so a bad day at either left a blank map and no explanation.
 *
 * Now each feed is watched two ways: a small probe (one tile, or RealEarth's time list) on a
 * 90-second beat, and the map's own tile successes and failures. A feed judged "bad" makes
 * `tileUrl` (lib/radar/products.ts) and Live Radar switch to a working source with an honest
 * note, and switch back when the feed answers again. Client-only; pure functions are tested.
 */
export type Feed = "iem" | "realearth";
type State = "unknown" | "ok" | "bad";

const state: Record<Feed, State> = { iem: "unknown", realearth: "unknown" };
const subs = new Set<() => void>();

export const feedState = (f: Feed) => state[f];
export const feedBad = (f: Feed) => state[f] === "bad";
/** A snapshot string for useSyncExternalStore. */
export const feedKey = () => `${state.iem}|${state.realearth}`;

export function setFeed(f: Feed, s: State) {
  if (state[f] === s) return;
  state[f] = s;
  subs.forEach((fn) => fn());
}

export function subscribeFeeds(fn: () => void) {
  subs.add(fn);
  return () => void subs.delete(fn);
}

/**
 * Is the map getting its tiles? `ok` and `err` count tile successes and failures since the
 * layers were built; `ms` is how long ago that was. "wait" means keep watching.
 */
export function tileVerdict(
  ok: number,
  err: number,
  ms: number,
): "ok" | "bad" | "wait" {
  if (ok >= 2 && err <= ok) return "ok";
  if (ok === 0 && err >= 4) return "bad";
  if (ok === 0 && ms >= 10_000) return "bad";
  if (ok > 0 && err >= 12 && err > ok * 2) return "bad";
  return "wait";
}

const PROBES: Record<Feed, string> = {
  iem: "https://mesonet.agron.iastate.edu/cache/tile.py/1.0.0/nexrad-n0q-900913/4/3/6.png",
  realearth:
    "https://realearth.ssec.wisc.edu/api/times?products=NOAA-MRMS-MergedReflectivityQCComposite",
};

function once(f: Feed): Promise<boolean> {
  if (f === "realearth")
    return fetch(PROBES.realearth, { signal: AbortSignal.timeout(6000) })
      .then(async (r) => {
        if (!r.ok) return false;
        const d = (await r.json()) as Record<string, string[]>;
        return (d["NOAA-MRMS-MergedReflectivityQCComposite"]?.length ?? 0) > 0;
      })
      .catch(() => false);
  return new Promise((ok) => {
    const img = new Image();
    const t = setTimeout(() => ok(false), 6000);
    img.onload = () => (clearTimeout(t), ok(true));
    img.onerror = () => (clearTimeout(t), ok(false));
    img.src = `${PROBES.iem}?_=${Math.floor(Date.now() / 60000)}`;
  });
}

/** Two tries, so one dropped request never flags a healthy feed. */
async function probe(f: Feed) {
  if (await once(f)) return true;
  await new Promise((ok) => setTimeout(ok, 1500));
  return once(f);
}

let started = false;
/** Starts the beat (once per page); safe to call from anywhere, does nothing on the server. */
export function watchFeeds() {
  if (started || typeof window === "undefined") return;
  started = true;
  const run = () =>
    (["iem", "realearth"] as const).forEach((f) =>
      probe(f).then((good) => {
        // A feed the map just saw failing stays bad until its probe answers again.
        setFeed(f, good ? "ok" : "bad");
      }),
    );
  run();
  setInterval(run, 90_000);
}
