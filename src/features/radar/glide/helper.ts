import type { Cells, Flow } from "@/lib/targetfilm/flow";
import type { FlowJob, Out, SheetJob, SheetOut } from "./glide.worker";

/** The smooth loop's worker: made with the first loop, let go a minute after the last. */
let worker: Worker | null = null;
let seq = 0;
let idle: ReturnType<typeof setTimeout> | null = null;
const jobs = new Map<
  number,
  { ok: (o: Out) => void; no: (e: Error) => void }
>();

/** Can this browser put the loop's pictures together off the page? (Safari 16.4, Chrome 69 and later.) */
export const canGlide = () =>
  typeof Worker === "function" && typeof OffscreenCanvas === "function";

function stop(why: string) {
  worker?.terminate();
  worker = null;
  for (const [id, j] of jobs) {
    jobs.delete(id);
    j.no(new Error(why));
  }
}
function hire() {
  if (worker) return worker;
  worker = new Worker(new URL("./glide.worker.ts", import.meta.url), {
    type: "module",
  });
  worker.onmessage = (e: MessageEvent<Out>) => {
    const j = jobs.get(e.data.id);
    jobs.delete(e.data.id);
    if ("error" in e.data) j?.no(new Error(e.data.error));
    else j?.ok(e.data);
    if (idle) clearTimeout(idle);
    idle = setTimeout(() => !jobs.size && stop("idle"), 60_000);
  };
  worker.onerror = (e) => {
    e.preventDefault();
    stop("the loop's worker failed");
  };
  return worker;
}
function ask<T extends Out>(job: Omit<SheetJob, "id"> | Omit<FlowJob, "id">) {
  const id = ++seq;
  return new Promise<T>((ok, no) => {
    jobs.set(id, { ok: ok as (o: Out) => void, no });
    hire().postMessage({ ...job, id });
  });
}

export const putTogether = (job: Omit<SheetJob, "id">) => ask<SheetOut>(job);
export const wayBetween = (a: Cells, b: Cells, most: number) =>
  ask<{ id: number; flow: Flow }>({ a, b, most }).then((r) => r.flow);
