/**
 * The owner's own pictures for the Newsroom (9.1), kept on this device only: a small box in the
 * browser's own storage. Nothing here is ever uploaded.
 */
const open = () =>
  new Promise<IDBDatabase>((ok, no) => {
    const r = indexedDB.open("sswx-newsroom", 1);
    r.onupgradeneeded = () => r.result.createObjectStore("pictures");
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });
async function run<T>(
  mode: IDBTransactionMode,
  work: (s: IDBObjectStore) => IDBRequest<T>,
) {
  const db = await open();
  try {
    return await new Promise<T>((ok, no) => {
      const q = work(db.transaction("pictures", mode).objectStore("pictures"));
      q.onsuccess = () => ok(q.result);
      q.onerror = () => no(q.error);
    });
  } finally {
    db.close();
  }
}
/** Keeps a picture and returns its name. */
export async function keepPicture(b: Blob, id = crypto.randomUUID()) {
  await run("readwrite", (s) => s.put(b, id));
  return id;
}
export const readPicture = (id: string) =>
  run<Blob | undefined>("readonly", (s) => s.get(id));
export const dropPicture = (id: string) =>
  run("readwrite", (s) => s.delete(id));
