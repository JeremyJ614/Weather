import { isStyleId } from "@/features/map/styles/types";

const num = (v: string | null, lo: number, hi: number, d: number) => {
  const n = Number(v);
  return v != null && v !== "" && Number.isFinite(n)
    ? Math.min(hi, Math.max(lo, n))
    : d;
};

/** The page address the worker was given; only the Social Corner's own /tv pages are framed. */
export function renderArgs(search: string) {
  const q = new URLSearchParams(search);
  const src = q.get("src") ?? "";
  if (!/^\/tv\?[\w=&%.:,+~ -]+$/.test(src) || src.length > 700) return null;
  const kind = q.get("kind") === "gif" ? "gif" : "video";
  let view: {
    center: [number, number];
    zoom: number;
    pitch: number;
    bearing: number;
  } | null = null;
  try {
    const v = JSON.parse(q.get("view") ?? "null");
    if (v && Array.isArray(v.center))
      view = {
        center: [Number(v.center[0]), Number(v.center[1])],
        zoom: Number(v.zoom),
        pitch: Number(v.pitch) || 0,
        bearing: Number(v.bearing) || 0,
      };
    if (
      view &&
      ![...view.center, view.zoom, view.pitch, view.bearing].every(
        Number.isFinite,
      )
    )
      view = null;
  } catch {
    view = null;
  }
  const style = q.get("style") ?? "";
  return {
    src,
    kind: kind as "gif" | "video",
    max: q.get("max") === "1",
    secs: num(q.get("secs"), 2, 120, 10),
    brand: q.get("brand") !== "0",
    style: isStyleId(style) ? style : null,
    view,
    w: Math.round(num(q.get("w"), 200, 4000, 1080)),
    h: Math.round(num(q.get("h"), 200, 4000, 1350)),
  };
}

export type RenderArgs = NonNullable<ReturnType<typeof renderArgs>>;
