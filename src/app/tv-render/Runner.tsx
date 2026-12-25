"use client";

import { useEffect, useRef } from "react";
import type { TvHandle } from "@/features/tv/capture";
import type { Sink } from "@/features/share/motion";
import { said } from "@/features/social/said";
import type { RenderArgs } from "./args";

/** What the worker reads from the page: still going, finished, or why not. */
export type RenderState =
  | { state: "working"; note: string; p: number }
  | { state: "done"; w: number; h: number; frames: number; fps: number }
  | { state: "failed"; error: string };

declare global {
  interface Window {
    __sswxRender?: RenderState;
  }
}

const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

/**
 * A frame sink that posts every picture to the worker (it answers `/__sswx/frame` itself).
 * The browser copies the canvas the moment `toBlob` is called, so encoding and posting run
 * alongside the next frame's drawing (a few at a time) instead of holding it up.
 */
function postSink(kind: "gif" | "video", seen: { n: number }, first = 0): Sink {
  const png = kind === "gif";
  const busy: Promise<void>[] = [];
  let fail: unknown = null;
  const one = async (c: HTMLCanvasElement, n: number, ms: number) => {
    const blob = await new Promise<Blob>((ok, no) =>
      c.toBlob(
        (b) => (b ? ok(b) : no(new Error("A frame came out empty."))),
        png ? "image/png" : "image/jpeg",
        0.95,
      ),
    );
    const r = await fetch(
      `/__sswx/frame?n=${n}&ms=${Math.round(ms * 100) / 100}`,
      { method: "POST", body: blob },
    );
    if (!r.ok) throw new Error("The worker did not take a frame.");
  };
  return {
    add: async (c, ms) => {
      if (fail) throw fail;
      const p = one(c, first + seen.n++, ms).catch((e) => {
        fail ??= e;
      });
      busy.push(p);
      if (busy.length >= 3) await busy.shift();
      if (fail) throw fail;
    },
    done: async () => {
      await Promise.all(busy.splice(0));
      if (fail) throw fail;
      return new Blob();
    },
  };
}

export function Runner({ args }: { args: RenderArgs }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const put = (s: RenderState) => (window.__sswxRender = s);
    (async () => {
      put({ state: "working", note: "Loading the page", p: 0 });
      const handle = () =>
        (frame.current?.contentWindow as Window | null)?.__sswxTv as
          TvHandle | undefined;
      // Up to two minutes for the page's first draw (a slow data feed or a cold map).
      let h = handle();
      for (let i = 0; i < 480 && !(h && h.ready()); i++) {
        await wait(250);
        h = handle();
      }
      if (!h || !h.ready()) throw new Error("The page never finished loading.");
      if (args.style) await h.basemap(args.style);
      if (args.view && h.hasMap()) h.jump(args.view);
      const { makeFile } = await import("@/features/social/make");
      const seen = { n: 0, fps: 0 };
      const r = await makeFile(h, {
        kind: args.kind,
        scale: args.max ? 2 : 1,
        secs: args.secs,
        end: args.end,
        brand: args.brand,
        progress: (p, note) => {
          put({ state: "working", note, p });
          void fetch(
            `/__sswx/progress?p=${p.toFixed(3)}&note=${encodeURIComponent(note)}`,
          ).catch(() => {});
        },
        cancelled: () => false,
        from: args.from,
        to: args.to || undefined,
        sink: (_w, _h, fps) => {
          seen.fps = fps;
          return postSink(args.kind, seen, args.from);
        },
      });
      put({ state: "done", w: r.w, h: r.h, frames: seen.n, fps: seen.fps });
    })().catch((e) =>
      put({
        state: "failed",
        error: said(e, "The render failed."),
      }),
    );
  }, [args]);

  return (
    <iframe
      ref={frame}
      src={args.src}
      title="Render"
      style={{
        position: "fixed",
        left: 0,
        top: 0,
        width: args.w,
        height: args.h,
        border: 0,
        background: "#000",
      }}
    />
  );
}
