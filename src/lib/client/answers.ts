/**
 * When each of the app's own data calls last answered, and since when one hasn't (upgrade 8.3,
 * owner's pick zzw4:9), so the "isn't answering" card can say so. It listens to the browser's own
 * list of finished requests: pages do nothing, and nothing extra is asked for.
 */
export type Answer = {
  /** The last good answer. */
  ok?: number;
  /** The first miss since then. */
  bad?: number;
  /** The newest miss, and the exact address that missed. */
  seen?: number;
  url?: string;
};
const KEY = "sswx-answers";
const CAP = 40;
/** A miss older than this says nothing about now. */
const FRESH = 5 * 60_000;

let log: Record<string, Answer> | null = null;
const heard = new Set<() => void>();
let saving: ReturnType<typeof setTimeout> | undefined;

function all() {
  if (log) return log;
  try {
    log = JSON.parse(localStorage.getItem(KEY) || "{}") as typeof log;
  } catch {}
  return (log ??= {});
}

function save() {
  saving = undefined;
  const newest = (a: Answer) => Math.max(a.ok ?? 0, a.seen ?? 0);
  const keep = Object.entries(all())
    .sort((a, b) => newest(b[1]) - newest(a[1]))
    .slice(0, CAP);
  try {
    localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(keep)));
  } catch {}
}

export function noteAnswer(url: string, status: number, now: number) {
  const u = new URL(url, location.href);
  if (u.origin !== location.origin || !u.pathname.startsWith("/api/")) return;
  // Safari doesn't say how a request ended; then the card leaves the times out.
  if (!status) return;
  const a = (all()[u.pathname] ??= {});
  if (status < 400) {
    a.ok = now;
    delete a.bad;
    delete a.seen;
    delete a.url;
  } else {
    a.bad ??= now;
    a.seen = now;
    a.url = u.pathname + u.search;
  }
  saving ??= setTimeout(save, 2000);
  heard.forEach((f) => f());
}

let watching = false;
/** Starts listening, once. */
export function watchAnswers() {
  if (watching || typeof PerformanceObserver === "undefined") return;
  watching = true;
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries() as (PerformanceResourceTiming & {
        responseStatus?: number;
      })[])
        noteAnswer(
          e.name,
          e.responseStatus ?? 0,
          Math.round(performance.timeOrigin + e.responseEnd),
        );
    }).observe({ type: "resource", buffered: true });
  } catch {}
}

/** The call that is failing now: the one that starts with `path`, or else the newest miss. */
export function missing(path: string | undefined, now: number): Answer | null {
  let best: Answer | null = null;
  for (const [p, a] of Object.entries(all())) {
    if (!a.seen || now - a.seen > FRESH || (path && !p.startsWith(path)))
      continue;
    if (!best || a.seen > best.seen!) best = a;
  }
  return best;
}

export function onAnswer(f: () => void) {
  heard.add(f);
  return () => {
    heard.delete(f);
  };
}

/** When the copy saved on this device for that address was made (public/sw.js keeps them), or null. */
export async function savedCopy(url: string): Promise<number | null> {
  try {
    const hit = await (await caches.open("sswx-last-v2")).match(url);
    return Number(hit?.headers.get("x-sswx-saved")) || null;
  } catch {
    return null;
  }
}
