import { isStyleId } from "@/features/map/styles/types";
import { FITS, fitOf, type FitId } from "@/lib/tv/fits";
import type { RenderView } from "./jobs";

/**
 * One set of Social Corner settings (upgrade 12.1, zzw7a:9): enough to make the same post again
 * with today's data. Nothing in it is a result, only what was picked.
 */
export type Recipe = {
  scene: string;
  fit: FitId;
  kind: "image" | "gif" | "video";
  max: boolean;
  secs: number;
  brand: boolean;
  /** The brand kit's end card on a video. */
  end: boolean;
  style: string;
  look: string;
  opts: Record<string, string>;
  place: { lat: number; lon: number; name: string } | null;
  /** Warning tracks only. */
  days: number;
  state: string;
  /** Where the owner put the map; null lets the page frame the day's weather itself. */
  view: RenderView | null;
  /** Made on a server (clips), or on this device. */
  server: boolean;
  /** A posting pack: every shape it makes (none: one file in `fit`), and whether it has a cover. */
  pack: FitId[];
  cover: boolean;
};

const KEY = /^[a-z]{1,12}$/i;
export const OPT = /^[\w .,:-]{1,40}$/;

/** The framed page's address. */
export function tvSrc(
  r: Pick<
    Recipe,
    "scene" | "fit" | "look" | "opts" | "place" | "days" | "state" | "style"
  >,
) {
  const q = new URLSearchParams({ scene: r.scene, clean: "1", fit: r.fit });
  if (r.look) q.set("o.look", r.look);
  if (r.place) {
    q.set("o.lat", String(r.place.lat));
    q.set("o.lon", String(r.place.lon));
    q.set("o.name", r.place.name.replace(/[^\w .,:-]/g, "").slice(0, 40));
  }
  for (const [k, v] of Object.entries(r.opts))
    if (v && KEY.test(k) && OPT.test(v)) q.set(`o.${k}`, v);
  if (r.scene === "tracks-warn") {
    q.set("o.days", String(r.days));
    q.set("o.state", r.state);
    q.set("o.warn", "1");
  }
  // The basemap rides in the address: a new map reloads the screen from the start with that
  // style (smooth and reliable), instead of swapping styles under a running screen.
  if (r.style) q.set("base", r.style);
  return `/tv?${q.toString()}`;
}

/** The address with the end card's seconds on it: the render page reads them, the TV page doesn't. */
export const withEnd = (src: string, secs: number) =>
  secs > 0 ? `${src}&end=${secs}` : src;
export const endIn = (src: string) => {
  const n = Number(
    new URLSearchParams(src.slice(src.indexOf("?") + 1)).get("end"),
  );
  return Number.isFinite(n) && n > 0 && n <= 6 ? n : 0;
};

const num = (v: unknown, lo: number, hi: number) =>
  typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi ? v : null;

/** A recipe read back from the database, or null when it isn't one. */
export function cleanRecipe(raw: unknown): Recipe | null {
  const r = (raw ?? {}) as Record<string, unknown>;
  if (typeof r.scene !== "string" || !/^[a-z0-9-]{2,40}$/.test(r.scene))
    return null;
  const fit = fitOf(typeof r.fit === "string" ? r.fit : null);
  const kind =
    r.kind === "gif" || r.kind === "video" || r.kind === "image"
      ? r.kind
      : null;
  if (!fit || !kind) return null;
  const opts: Record<string, string> = {};
  for (const [k, v] of Object.entries((r.opts ?? {}) as object))
    if (KEY.test(k) && typeof v === "string" && OPT.test(v)) opts[k] = v;
  const p = r.place as Recipe["place"] | undefined;
  const v = r.view as Partial<RenderView> | null | undefined;
  const lon = num(v?.center?.[0], -180, 180);
  const lat = num(v?.center?.[1], -90, 90);
  const zoom = num(v?.zoom, 0, 24);
  return {
    scene: r.scene,
    fit: fit.id,
    kind,
    max: r.max === true,
    secs: num(r.secs, 2, 120) ?? 10,
    brand: r.brand !== false,
    end: r.end !== false,
    style: typeof r.style === "string" && isStyleId(r.style) ? r.style : "",
    look:
      typeof r.look === "string" && /^[a-z0-9-]{1,30}$/.test(r.look)
        ? r.look
        : "",
    opts,
    place:
      p &&
      num(p.lat, -90, 90) != null &&
      num(p.lon, -180, 180) != null &&
      typeof p.name === "string"
        ? { lat: p.lat, lon: p.lon, name: p.name.slice(0, 60) }
        : null,
    days: num(r.days, 1, 730) ?? 30,
    state:
      typeof r.state === "string" && /^[A-Z]{2}$/.test(r.state)
        ? r.state
        : "US",
    view:
      lon != null && lat != null && zoom != null
        ? {
            center: [lon, lat],
            zoom,
            pitch: num(v?.pitch, 0, 85) ?? 0,
            bearing: num(v?.bearing, -360, 360) ?? 0,
          }
        : null,
    server: r.server !== false,
    pack: Array.isArray(r.pack)
      ? FITS.filter((f) => (r.pack as unknown[]).includes(f.id)).map(
          (f) => f.id,
        )
      : [],
    cover: r.cover === true,
  };
}

/** A short fingerprint: the same settings, in whatever order they were picked, give the same one. */
export function hashOf(r: Recipe) {
  const s = JSON.stringify([
    r.scene,
    r.fit,
    r.kind,
    r.max,
    r.secs,
    r.brand,
    r.end,
    r.style,
    r.look,
    Object.entries(r.opts)
      .filter(([, v]) => v)
      .sort(([a], [b]) => (a < b ? -1 : 1)),
    r.place && [r.place.lat.toFixed(3), r.place.lon.toFixed(3)],
    r.scene === "tracks-warn" ? [r.days, r.state] : 0,
    r.view && [
      r.view.center.map((x) => x.toFixed(2)),
      r.view.zoom.toFixed(1),
      Math.round(r.view.pitch),
      Math.round(r.view.bearing),
    ],
    r.server,
    // Left out when there is none, so a single file keeps the fingerprint it always had.
    ...(r.pack.length ? [r.pack, r.cover] : []),
  ]);
  let a = 0xdeadbeef;
  let b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  return `${(a >>> 0).toString(36)}${(b >>> 0).toString(36)}`.padStart(6, "0");
}

export type Saved = {
  id: string;
  hash: string;
  name: string;
  spec: Recipe;
  star: boolean;
  sort: number;
  uses: number;
  used_at: string;
};
export function cleanSaved(raw: unknown): Saved[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((x) => {
    const spec = cleanRecipe((x as Saved)?.spec);
    return spec ? [{ ...(x as Saved), spec }] : [];
  });
}
