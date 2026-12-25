"use client";

import { useEffect, useRef, useState } from "react";
import type { TvHandle } from "@/features/tv/capture";
import type { Stopped } from "@/features/social/resume";
import { said } from "@/features/social/said";
import type { Out } from "@/features/social/tray";
import { tvSrc, type Recipe } from "@/lib/social/recipe";

/** One file to make on this device. */
export type Task = {
  id: string;
  recipe: Recipe;
  /** What the owner calls it: "Hail map · Square". */
  label: string;
  /** Its posting pack, and what its cover says (a cover is a picture of the same page). */
  pack?: string;
  cover?: { title: string; kick: string };
  /** Not a file itself: opens the page, then says which files to make from it. */
  then?: (h: TvHandle) => Promise<Task[]>;
};
export type Busy = {
  id: string;
  p: number;
  note: string;
  label: string;
  /** Files still in line. */
  line: string[];
};

const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const inFront = () =>
  new Promise<void>((ok) => {
    if (document.visibilityState === "visible") return ok();
    const f = () => {
      if (document.visibilityState !== "visible") return;
      document.removeEventListener("visibilitychange", f);
      ok();
    };
    document.addEventListener("visibilitychange", f);
  });
/** A stopped video starts again by itself once, if that was recent; after that it waits for a tap. */
const OWN_START_MS = 2 * 3_600_000;

/**
 * Makes files on this device one after another (upgrade 12.1): one, a whole posting pack or every
 * favorite. Each page is opened fresh with today's data. A video that was cut off (the app closed,
 * the phone took its encoder back) carries on from the last part it kept.
 */
export function useMaker(o: {
  handle: () => TvHandle | undefined;
  /** Puts a recipe's page on the stage, loaded fresh. */
  show: (r: Recipe) => void;
  /** Seconds of its story, and of the end card after it. */
  secs: (r: Recipe, h: TvHandle) => Promise<{ story: number; end: number }>;
  /** A file is ready. */
  made?: (t: Task, out: Out) => void;
}) {
  const [busy, setBusy] = useState<Busy | null>(null);
  const [note, setNote] = useState("");
  const [outs, setOuts] = useState<Out[]>([]);
  const [left, setLeft] = useState<Stopped[]>([]);
  const queue = useRef<Task[]>([]);
  const working = useRef(false);
  const stop = useRef(false);

  const open = async (r: Recipe) => {
    const was = o.handle();
    o.show(r);
    for (let i = 0; i < 160 && !stop.current; i++) {
      await wait(250);
      const h = o.handle();
      if (!h || h === was || !(h.ready() || i > 140)) continue;
      if (r.view && h.hasMap()) {
        h.jump(r.view);
        await wait(300);
      }
      return h;
    }
    return undefined;
  };
  const tell = (t: Task, p: number, n: string) =>
    setBusy({
      id: t.id,
      p,
      note: n,
      label: t.label,
      line: queue.current.map((x) => x.id),
    });

  const one = async (t: Task, h: TvHandle): Promise<Out> => {
    const r = t.recipe;
    const { story, end } = await o.secs(r, h);
    const out = (blob: Blob, w: number, ht: number, ext: string): Out => ({
      id: t.id,
      at: Date.now(),
      url: URL.createObjectURL(blob),
      file: new File(
        [blob],
        `sswx-${r.scene}-${r.fit}${t.cover ? "-cover" : ""}-${w}x${ht}.${ext}`,
        { type: blob.type },
      ),
      kind: t.cover ? "image" : r.kind,
      w,
      h: ht,
      label: t.cover ? "Cover" : t.label,
      fit: r.fit,
      pack: t.pack,
      cover: !!t.cover,
    });
    if (t.cover) {
      tell(t, 0.3, "Making the cover");
      const { makeCover } = await import("@/features/social/cover");
      const blob = await makeCover(h, {
        kind: r.kind,
        secs: story,
        ...t.cover,
      });
      const { w, h: ht } = h.size();
      return out(blob, w, ht, "jpg");
    }
    const { makeFile } = await import("@/features/social/make");
    const keep =
      r.kind === "image" ? null : await import("@/features/social/resume");
    for (let go = 1; ; go++) {
      // Written down first, so even a stop in the first second is remembered.
      await keep
        ?.remember({ id: t.id, label: t.label, recipe: r, pack: t.pack })
        .catch(() => {});
      let again = false;
      try {
        const m = await makeFile(h, {
          kind: r.kind,
          scale: r.max ? 2 : 1, // clips size themselves from this (features/social/size.ts)
          secs: story + end,
          end,
          brand: r.brand,
          progress: (p, n) => tell(t, p, n),
          cancelled: () => stop.current,
          keep:
            keep && r.kind === "video"
              ? (w, ht, fps, n) => keep.keptSink(t.id, w, ht, fps, n)
              : undefined,
        });
        return out(m.blob, m.w, m.h, m.ext);
      } catch (e) {
        again = !!keep && e instanceof keep.Again && go < 4 && !stop.current;
        if (!again) throw e;
        if ((e as { over?: boolean }).over) await keep!.forget(t.id);
        tell(t, 0, "Picking up where it stopped");
        await inFront();
        await wait(400);
      } finally {
        // Finished, cancelled or failed for good: nothing to carry on from.
        if (!again) await keep?.forget(t.id).catch(() => {});
      }
    }
  };

  /** Makes a list of files; `here`: the first one is the page already on the stage. */
  const run = async (list: Task[], here = false, why = "") => {
    queue.current.push(...list);
    if (working.current) return;
    working.current = true;
    stop.current = false;
    setNote(why);
    const bad: string[] = [];
    // The page on the stage right now, when it is known to be the one the next file needs.
    let on = here ? list[0].recipe : null;
    const same = (a: Recipe, b: Recipe) =>
      tvSrc(a) === tvSrc(b) &&
      JSON.stringify(a.view) === JSON.stringify(b.view);
    const { keepOut } = await import("@/features/social/tray");
    while (queue.current.length && !stop.current) {
      const t = queue.current.shift()!;
      try {
        const kept = on && same(on, t.recipe);
        tell(t, 0, kept ? "Starting" : "Opening the page");
        const h = kept ? o.handle() : await open(t.recipe);
        if (stop.current) break;
        on = h ? t.recipe : null;
        if (!h) throw new Error("The page never finished loading. Try again.");
        if (t.then) {
          queue.current.unshift(...(await t.then(h)));
          continue;
        }
        const x = await one(t, h);
        setOuts((all) => [x, ...all.filter((y) => y.id !== x.id)]);
        void keepOut(x).catch(() => {});
        o.made?.(t, x);
      } catch (e) {
        if (stop.current) break;
        const m = said(e, "That didn't work. Try again.");
        bad.push(list.length > 1 || t.pack ? `${t.label}: ${m}` : m);
      }
    }
    if (stop.current) {
      queue.current = [];
      setNote("Stopped.");
    } else if (bad.length) setNote(bad.join(" "));
    working.current = false;
    setBusy(null);
  };

  const carryOn = (j: Stopped) => {
    setLeft((l) => l.filter((x) => x.id !== j.id));
    return run(
      [{ id: j.id, recipe: j.recipe, label: j.label, pack: j.pack }],
      false,
      j.done && j.total
        ? `Picking up "${j.label}" at ${Math.round((j.done / j.total) * 100)}%, where it stopped.`
        : `Starting "${j.label}" again.`,
    );
  };
  const letGo = async (j: Stopped) => {
    setLeft((l) => l.filter((x) => x.id !== j.id));
    const { forget } = await import("@/features/social/resume");
    await forget(j.id).catch(() => {});
  };

  // What this device made lately comes back, and a video the app closed on starts again, once.
  const looked = useRef(false);
  const carry = useRef(carryOn);
  useEffect(() => {
    carry.current = carryOn;
  });
  useEffect(() => {
    if (looked.current || typeof indexedDB === "undefined") return;
    looked.current = true;
    void import("@/features/social/tray")
      .then((m) => m.keptOuts())
      .then((l) => setOuts((now) => [...now, ...l]))
      .catch(() => {});
    void (async () => {
      const { stopped } = await import("@/features/social/resume");
      const all = await stopped().catch(() => []);
      if (!all.length) return;
      const [j, ...rest] = all;
      const now = j.tries < 2 && Date.now() - j.beat < OWN_START_MS;
      setLeft(now ? rest : all);
      if (now) void carry.current(j);
    })();
  }, []);

  return {
    busy,
    note,
    say: setNote,
    outs,
    drop: (id: string) => {
      const x = outs.find((y) => y.id === id);
      if (x) URL.revokeObjectURL(x.url);
      setOuts((all) => all.filter((y) => y.id !== id));
      void import("@/features/social/tray")
        .then((m) => m.dropOut(id))
        .catch(() => {});
    },
    left,
    carryOn,
    letGo,
    run,
    cancel: () => {
      stop.current = true;
    },
  };
}
