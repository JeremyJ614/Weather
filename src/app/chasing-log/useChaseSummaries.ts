"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  decodeTrack,
  type StoredChase,
} from "@/features/replay/chaselog/codec";
import type { ChaseRow } from "./ChaseLogView";
import { summarize, type ChaseSummary } from "./summary";
import type { StatsIn, StatsOut } from "./stats.worker";

/** Summaries by chase id: from the saved row, else this device's cache, else measured in a worker. */
export type Summaries = Record<string, ChaseSummary>;

const DB = "sswx-chase-summaries";
const STORE = "s";

/** A tiny IndexedDB cache; a saved chase's route never changes, so its summary is kept per id. */
function idb(): Promise<IDBDatabase | null> {
  return new Promise((ok) => {
    try {
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(STORE);
      r.onsuccess = () => ok(r.result);
      r.onerror = () => ok(null);
    } catch {
      ok(null);
    }
  });
}
const get = (db: IDBDatabase, id: string) =>
  new Promise<ChaseSummary | undefined>((ok) => {
    const q = db.transaction(STORE).objectStore(STORE).get(id);
    q.onsuccess = () => ok(q.result as ChaseSummary | undefined);
    q.onerror = () => ok(undefined);
  });
const put = (db: IDBDatabase, id: string, v: ChaseSummary) => {
  try {
    db.transaction(STORE, "readwrite").objectStore(STORE).put(v, id);
  } catch {
    // Storage full or blocked: measured again next visit.
  }
};

const hasSummary = (
  r: ChaseRow,
): r is ChaseRow & { facts: NonNullable<ChaseRow["facts"]> } =>
  !!(r.facts && r.sketch && r.bbox && r.duration_min != null);

const fromRow = (r: ChaseRow): [string, ChaseSummary][] =>
  hasSummary(r)
    ? [
        [
          r.id,
          {
            duration_min: r.duration_min!,
            bbox: r.bbox as ChaseSummary["bbox"],
            sketch: r.sketch!,
            facts: r.facts,
          },
        ],
      ]
    : [];

/**
 * Every chase's summary without loading a route when the row carries one (all chases saved from
 * now on). An older chase is looked up in the device cache, else its payload is fetched five at a
 * time, measured in a worker and the summary is saved back on the row, so it is measured once ever.
 */
export function useChaseSummaries(chases: ChaseRow[]) {
  const [sums, setSums] = useState<Summaries>({});
  const [failed, setFailed] = useState(false);
  const [measuring, setMeasuring] = useState(false);
  const asked = useRef(new Set<string>());

  useEffect(() => {
    const asking = asked.current;
    const missing = chases.filter((c) => !hasSummary(c) && !asking.has(c.id));
    if (!missing.length) return;
    missing.forEach((c) => asking.add(c.id));
    let live = true;
    let worker: Worker | null = null;
    (async () => {
      setMeasuring(true);
      const db = await idb();
      const todo: string[] = [];
      for (const c of missing) {
        const hit = db ? await get(db, c.id) : undefined;
        if (hit && live) setSums((m) => ({ ...m, [c.id]: hit }));
        else if (!hit) todo.push(c.id);
      }
      if (todo.length && live) {
        const { supabaseBrowser } = await import("@/lib/supabase/browser");
        const sb = supabaseBrowser();
        try {
          worker = new Worker(new URL("./stats.worker.ts", import.meta.url), {
            type: "module",
          });
        } catch {
          worker = null;
        }
        for (let i = 0; i < todo.length && live; i += 5) {
          const { data, error } = await sb
            .from("chases")
            .select("id,payload")
            .in("id", todo.slice(i, i + 5));
          if (error || !data) {
            setFailed(true);
            break;
          }
          for (const row of data as { id: string; payload: StoredChase }[]) {
            let done = await new Promise<ChaseSummary | null>((ok) => {
              if (!worker) return ok(null);
              const w = worker;
              const off = () => {
                w.removeEventListener("message", on);
                w.removeEventListener("error", fail);
              };
              const on = (e: MessageEvent<StatsOut>) => {
                if (e.data.id !== row.id) return;
                off();
                ok(e.data.summary);
              };
              // A worker that fails to start or throws must not leave the season map empty.
              const fail = () => {
                off();
                ok(null);
              };
              w.addEventListener("message", on);
              w.addEventListener("error", fail);
              w.postMessage({
                id: row.id,
                payload: row.payload,
              } satisfies StatsIn);
            });
            if (!done) {
              try {
                const track = decodeTrack(row.payload.track);
                if (track.length >= 2)
                  done = summarize(track, row.payload.torn ?? []);
              } catch {
                /* unreadable: keeps its log numbers only */
              }
            }
            if (!done || !live) continue;
            setSums((m) => ({ ...m, [row.id]: done }));
            if (db) put(db, row.id, done);
            // Saved on the row, so the next visit (on any device) reads it without the route.
            void sb.from("chases").update(done).eq("id", row.id);
          }
        }
      }
      if (live) setMeasuring(false);
    })();
    return () => {
      live = false;
      worker?.terminate();
      // A run that was cut short asks again on the next change.
      missing.forEach((c) => asking.delete(c.id));
    };
  }, [chases]);

  // A chase added or edited here carries its own numbers; those win over the ones read first.
  const all = useMemo<Summaries>(
    () => ({ ...sums, ...Object.fromEntries(chases.flatMap(fromRow)) }),
    [sums, chases],
  );
  return { sums: all, failed, measuring };
}
