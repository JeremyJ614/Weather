"use client";

import { useEffect, useRef, useState } from "react";
import { groundUrl } from "@/features/stormscope/Viewer";
import type { Built } from "./volume";
import { engineState, type ArSettings } from "./controls";

type Api = { set: (p: object) => Promise<void>; dispose: () => void };

/** The scan in 3D before the camera: StormScope's orbit view (drag to turn, pinch to zoom). */
export default function ArPreview({
  built,
  base,
  set,
}: {
  built: Built;
  /** Where an example storm's ground map is. */
  base?: string;
  set: ArSettings;
}) {
  const box = useRef<HTMLDivElement>(null);
  const api = useRef<Api | null>(null);
  const [state, setState] = useState<"loading" | "ok" | "error">("loading");
  // The settings when the view is made (later changes go through `set`).
  const first = useRef(set);
  useEffect(() => {
    first.current = set;
  });

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let gone = false;
    (async () => {
      const [THREE, { createScope }] = await Promise.all([
        import("three"),
        import("@/features/stormscope/engine"),
      ]);
      if (gone) return;
      const tier = document.documentElement.dataset.tier;
      const a = (await createScope(THREE, el, {
        // A scan opened from a file has no ground picture of its own: Mapbox's map of the box.
        man: base ? built.man : { ...built.man, ground: "plain" },
        data: built.data,
        base: base ?? "/stormscope/none/",
        groundUrl,
        state: {
          steps: tier === "high" ? 900 : tier === "low" ? 260 : 520,
          ...engineState(first.current, built.man, 2.5),
        },
      })) as Api;
      if (gone) return a.dispose();
      api.current = a;
      setState("ok");
    })().catch(() => !gone && setState("error"));
    return () => {
      gone = true;
      api.current?.dispose();
      api.current = null;
    };
  }, [built, base]);

  useEffect(() => {
    void api.current?.set(engineState(set, built.man, 2.5));
  }, [set, built]);

  return (
    <div
      ref={box}
      className="relative h-[min(56vh,28rem)] min-h-72 touch-none overflow-hidden rounded-2xl border border-line bg-[#07080d]"
      aria-label="3D radar scan: drag to turn, pinch to zoom"
    >
      {state !== "ok" && (
        <p className="absolute inset-0 grid place-items-center p-4 text-center text-sm text-muted">
          {state === "loading"
            ? "Drawing the 3D scan…"
            : "This device couldn't draw the 3D scan (it needs WebGL 2)."}
        </p>
      )}
    </div>
  );
}
