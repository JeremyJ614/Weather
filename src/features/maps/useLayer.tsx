"use client";

import { useEffect, useState } from "react";
import type { WarnKind } from "@/lib/warnfx";
import type { Swatch } from "./UsMap";
import { inColors } from "@/lib/colors/cv";

export type Layer = {
  title: string;
  valid: string | null;
  polys: { c: string; d: string; k?: WarnKind }[];
  legend: Swatch[];
  /** What to say when nothing is drawn, in plain words from the source. */
  note?: string | null;
};
const cache = new Map<string, Promise<Layer>>();

/** A projected national product from /api/maps/layer, cached per page view. */
export function useLayer(id: string) {
  const [state, setState] = useState<{
    id: string;
    layer?: Layer;
    error?: boolean;
  }>({ id: "" });
  useEffect(() => {
    let live = true;
    let p = cache.get(id);
    if (!p) {
      p = fetch(inColors(`/api/maps/layer?p=${id}`)).then(async (r) => {
        if (!r.ok) throw new Error("map");
        return (await r.json()) as Layer;
      });
      p.catch(() => cache.delete(id));
      cache.set(id, p);
    }
    p.then((layer) => live && setState({ id, layer })).catch(
      () => live && setState({ id, error: true }),
    );
    return () => {
      live = false;
    };
  }, [id]);
  const cur = state.id === id ? state : null;
  const status: "loading" | "ready" | "error" | "empty" = !cur
    ? "loading"
    : cur.error
      ? "error"
      : cur.layer!.polys.length
        ? "ready"
        : "empty";
  return { layer: cur?.layer, status };
}

/** Draws a layer's polygons (for UsMap children). */
export function Polys({ polys }: { polys: Layer["polys"] }) {
  // A hairline of the same color closes the seams between bands (W6C).
  return polys.map((p, i) => (
    <path
      key={i}
      d={p.d}
      fill={p.c}
      stroke={p.c}
      strokeWidth={0.6}
      strokeLinejoin="round"
    />
  ));
}
