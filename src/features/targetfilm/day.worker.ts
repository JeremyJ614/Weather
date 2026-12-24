import { work, type DayAnswer, type DayJob } from "./day";

self.onmessage = async (e: MessageEvent<DayJob>) => {
  const { id } = e.data;
  try {
    const got = await work(e.data);
    self.postMessage({ id, ...got } satisfies DayAnswer, {
      transfer: got.data ? [got.data.buffer as ArrayBuffer] : [],
    });
  } catch (err) {
    self.postMessage({
      id,
      error: err instanceof Error ? err.message : String(err),
    } satisfies DayAnswer);
  }
};
// It runs. A worker that never says so is not waited for: the page does its work instead.
self.postMessage({ id: 0 } satisfies DayAnswer);
