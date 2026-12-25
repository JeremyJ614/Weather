/** The Social Corner's own storage on this device: videos on the way, and what was made lately. */
export const open = () =>
  new Promise<IDBDatabase>((ok, no) => {
    const r = indexedDB.open("sswx-social", 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore("jobs", { keyPath: "id" });
      r.result.createObjectStore("parts", { keyPath: ["job", "n"] });
      r.result.createObjectStore("files", { keyPath: "id" });
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  });
export const ask = <T>(q: IDBRequest<T>) =>
  new Promise<T>((ok, no) => {
    q.onsuccess = () => ok(q.result);
    q.onerror = () => no(q.error);
  });
export const store = (
  db: IDBDatabase,
  s: "jobs" | "parts" | "files",
  write = false,
) => db.transaction(s, write ? "readwrite" : "readonly").objectStore(s);
/** Opens it for one piece of work and closes it after. */
export async function within<T>(work: (db: IDBDatabase) => Promise<T>) {
  const db = await open();
  try {
    return await work(db);
  } finally {
    db.close();
  }
}
