import type {
  FieldJob,
  FieldOut,
  Job,
  Out,
  PlateJob,
  PlateOut,
  TypeJob,
  TypeOut,
} from "./plate.worker";

/** The studio's helpers: one for the ground and one for forecast fields, so neither waits. */
type Hand = {
  worker: Worker;
  jobs: Map<number, { ok: (o: Out) => void; no: (e: Error) => void }>;
};
const hands: Record<string, Hand | undefined> = {};
let seq = 0;

function hire(name: string): Hand {
  const have = hands[name];
  if (have) return have;
  const worker = new Worker(new URL("./plate.worker.ts", import.meta.url), {
    type: "module",
  });
  const hand: Hand = { worker, jobs: new Map() };
  const stop = (why: string) => {
    worker.terminate();
    if (hands[name] === hand) delete hands[name];
    for (const j of hand.jobs.values()) j.no(new Error(why));
    hand.jobs.clear();
  };
  worker.onmessage = (e: MessageEvent<Out>) => {
    const j = hand.jobs.get(e.data.id);
    hand.jobs.delete(e.data.id);
    if ("error" in e.data) {
      j?.no(new Error(e.data.error));
      // The next try gets a fresh helper, not the one that just failed.
      if (!hand.jobs.size) stop("the studio's helper is starting over");
    } else j?.ok(e.data);
  };
  worker.onerror = (e) => {
    e.preventDefault();
    stop("the studio's helper failed");
  };
  return (hands[name] = hand);
}
type Bare<T> = T extends unknown ? Omit<T, "id"> : never;
function ask<T extends Out>(name: string, job: Bare<Job>) {
  const id = ++seq;
  const hand = hire(name);
  return new Promise<T>((ok, no) => {
    hand.jobs.set(id, { ok: ok as (o: Out) => void, no });
    hand.worker.postMessage({ ...job, id });
  });
}

export const makePlate = (job: Omit<PlateJob, "id" | "kind">) =>
  ask<PlateOut>("ground", { ...job, kind: "plate" });
export const readField = (job: Omit<FieldJob, "id" | "kind">) =>
  ask<FieldOut>("fields", { ...job, kind: "field" });
export const readTypes = (job: Omit<TypeJob, "id" | "kind">) =>
  ask<TypeOut>("fields", { ...job, kind: "type" });

/** Lets both go (the page was closed). */
export function dismiss() {
  for (const k of Object.keys(hands)) {
    hands[k]?.worker.terminate();
    delete hands[k];
  }
}
