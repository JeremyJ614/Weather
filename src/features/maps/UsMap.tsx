"use client";

import {
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { Check, Download, Hand, Minus, Plus, Scan, Share2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { pickCities, type City } from "@/lib/map/cityLabels";
import type { Warped } from "@/lib/map/albersWarp";
import { type StyleId } from "@/features/map/styles/types";
import { readMapConfig } from "@/features/map/config";
import { lookFor, nationalFor } from "@/lib/map/settings";
import { warmMap } from "@/features/map/warm";
import { QuickMap } from "./QuickMap";
import { useZoom } from "./useZoom";
import type { Frames } from "./frames";
import type { GlHandle } from "./UsGl";
import type { GeoIn } from "./geoWork";
import type { SvgGeo } from "./svgGeo";
import type { NationalCard, Story } from "./nationalShare";
import s from "./UsMap.module.css";

// The real-map view loads only when a viewer picks a basemap for the national map.
const UsGl = dynamic(() => import("./UsGl"), { ssr: false });
/** "flat" is the app's own Albers drawing; anything else is a basemap the map sits on. */
type Look = "flat" | StyleId;
const heard = new Set<() => void>();
/** The owner's look for this page's national map (Admin → Maps → National maps, fix list 9). */
function readLook(page: string, any = false): Look {
  const { settings } = readMapConfig();
  return any ? lookFor(settings, page) : nationalFor(settings, page);
}
function watchLook(f: () => void) {
  heard.add(f);
  window.addEventListener("storage", f);
  return () => {
    heard.delete(f);
    window.removeEventListener("storage", f);
  };
}
/** 3D terrain on a basemap: "auto" is on for fast phones and computers, off for slower ones. */
type Relief = "auto" | "on" | "off";
const RELIEF_KEY = "sswx.usmap.relief";
let reliefNow: Relief | null = null;
function readRelief(): Relief {
  if (reliefNow) return reliefNow;
  try {
    const v = localStorage.getItem(RELIEF_KEY);
    return v === "on" || v === "off" ? v : "auto";
  } catch {
    return "auto";
  }
}
/** The data layer is drawn at this many pixels per canvas unit, then laid on the real map. */
const PIC_K = 3;

/** A legend entry; `outline` draws it as an outlined box (a border color, not a fill). */
export type Swatch = { label: string; color: string; outline?: boolean };
/** One picked thing on a map, for "Share details?" (drawn by ./details). */
export type MapDetail = { title: string; color: string; lines: string[] };
type Base = {
  states: { id: string; d: string }[];
  nation: string;
  labels: { abbr: string; x: number; y: number }[];
};

let basePromise: Promise<Base> | null = null;
/** The country's outlines, once per visit (a failed try is asked again next time). */
export const loadBase = () =>
  (basePromise ??= fetch("/api/maps/base")
    .then((r) => (r.ok ? (r.json() as Promise<Base>) : Promise.reject()))
    .catch((e) => {
      basePromise = null;
      throw e;
    }));

export const W = 975;
export const H = 610;

const PROPS = [
  "fill",
  "fill-opacity",
  "stroke",
  "stroke-width",
  "stroke-opacity",
  "stroke-dasharray",
  "stroke-linejoin",
  "stroke-linecap",
  "opacity",
  "display",
  "visibility",
  "font-family",
  "font-size",
  "font-weight",
  "letter-spacing",
  "text-anchor",
  "paint-order",
  "filter",
  "mix-blend-mode",
  "image-rendering",
];

/**
 * A picture or reading taken mid-animation keeps that frame (W2: chase pins read at opacity 0 on
 * first load, so only faint rings showed until something redrew). Entrance animations jump to
 * their end; looping ones are read at their resting style. Returns what restarts the loops.
 */
function settle(svg: SVGSVGElement) {
  const looping: Animation[] = [];
  for (const a of svg.getAnimations?.({ subtree: true }) ?? []) {
    try {
      a.finish();
    } catch {
      looping.push(a);
      a.cancel();
    }
  }
  return () => looping.forEach((a) => a.play());
}

/**
 * The live SVG as a decoded picture, 975×610. `prune` trims the copy (after the live
 * presentation was copied onto it), so the data layer can be taken alone.
 */
export async function svgImage(
  svg: SVGSVGElement,
  prune?: (clone: SVGSVGElement) => void,
) {
  const css = getComputedStyle(document.documentElement);
  const restart = settle(svg);
  // CSS-module classes do not travel with a standalone SVG, so copy each
  // element's computed presentation onto the clone (else land paints black
  // and the data layer vanishes).
  const clone = svg.cloneNode(true) as SVGSVGElement;
  const live = [svg, ...svg.querySelectorAll("*")];
  const copy = [clone, ...clone.querySelectorAll("*")];
  live.forEach((el, i) => {
    const cs = getComputedStyle(el);
    const out = copy[i] as SVGElement;
    out.removeAttribute("class");
    out.setAttribute(
      "style",
      PROPS.map((p) => `${p}:${cs.getPropertyValue(p)}`).join(";"),
    );
  });
  restart();
  prune?.(clone);
  clone.setAttribute("width", String(W));
  clone.setAttribute("height", String(H));
  let xml = new XMLSerializer().serializeToString(clone);
  xml = xml.replace(
    /var\(--([a-z0-9-]+)\)/gi,
    (_, v) => css.getPropertyValue(`--${v}`).trim() || "#888",
  );
  // Inline any raster so the export carries it.
  const hrefs = [
    ...new Set(
      [...xml.matchAll(/href="((?:\/|https?:|blob:)[^"]+)"/g)].map((m) => m[1]),
    ),
  ];
  for (const h of hrefs) {
    const blob = await fetch(h.replace(/&amp;/g, "&"))
      .then((r) => (r.ok ? r.blob() : null))
      .catch(() => null);
    if (!blob) continue;
    const data = await new Promise<string>((ok) => {
      const fr = new FileReader();
      fr.onload = () => ok(String(fr.result));
      fr.readAsDataURL(blob);
    });
    xml = xml.split(h).join(data);
  }
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`;
  await img.decode();
  return img;
}

/** A map picture (975:610) framed with the title band and legend, as a PNG. */
function compose(
  img: CanvasImageSource,
  title: string,
  sub: string,
  legend: Swatch[],
  /** Just the map, without the title band and legend (for layouts that frame it). */
  bare = false,
) {
  const css = getComputedStyle(document.documentElement);
  // 2925 pixels across: past 2160 on the short side, like every share (Fix list #44 item 5).
  const k = 3;
  if (bare) {
    const c = document.createElement("canvas");
    c.width = W * k;
    c.height = H * k;
    c.getContext("2d")!.drawImage(img, 0, 0, W * k, H * k);
    return new Promise<Blob>((ok) => c.toBlob((b) => ok(b!), "image/png"));
  }
  const band = 92;
  const foot = legend.length ? 70 : 24;
  const c = document.createElement("canvas");
  c.width = W * k;
  c.height = (H + band + foot) * k;
  const g = c.getContext("2d")!;
  g.scale(k, k);
  g.fillStyle = css.getPropertyValue("--bg").trim() || "#0b0c14";
  g.fillRect(0, 0, W, H + band + foot);
  const font = getComputedStyle(document.body).fontFamily;
  g.fillStyle = css.getPropertyValue("--accent").trim() || "#d9b76f";
  g.font = `700 13px ${font}`;
  g.fillText("SSWX WEATHER CENTER", 28, 34);
  g.fillStyle = "#fff";
  g.font = `800 26px ${font}`;
  g.fillText(title, 28, 66);
  g.fillStyle = css.getPropertyValue("--muted").trim() || "#999";
  g.font = `500 14px ${font}`;
  g.fillText(sub, 28, 86);
  g.drawImage(img, 0, band, W, H);
  let x = 28;
  g.font = `600 13px ${font}`;
  for (const l of legend) {
    if (l.outline) {
      g.strokeStyle = l.color;
      g.lineWidth = 2;
      g.strokeRect(x + 1, H + band + 25, 14, 14);
    } else {
      g.fillStyle = l.color;
      g.fillRect(x, H + band + 24, 16, 16);
    }
    g.fillStyle = "#ddd";
    g.fillText(l.label, x + 22, H + band + 37);
    x += 30 + g.measureText(l.label).width;
    if (x > W - 120) break;
  }
  g.fillStyle = css.getPropertyValue("--muted").trim() || "#999";
  g.font = `600 11px ${font}`;
  g.fillText("weather.sswx.space", W - 140, H + band + foot - 10);
  return new Promise<Blob>((ok) => c.toBlob((b) => ok(b!), "image/png"));
}

/** Turns the live SVG into a 3× PNG with a title band and legend. */
export async function toPng(
  svg: SVGSVGElement,
  title: string,
  sub: string,
  legend: Swatch[],
  bare = false,
) {
  return compose(await svgImage(svg), title, sub, legend, bare);
}

/** The live map picture (a GL canvas shot) as the same titled PNG a flat map saves. */
export const shotPng = compose;

/**
 * A static national map in the app's style: dark land on a dark sea, the data
 * layer clipped to the country, state lines and labels over it, the outline
 * glowing in the primary color. Not interactive by design: it opens framed on
 * the whole country, and saves as a titled PNG.
 */
export function UsMap({
  title,
  sub,
  legend,
  status,
  file,
  children,
  overlay,
  onTap,
  actions = true,
  card,
  zoomable = true,
  steadyData = false,
  view,
  maxZoom = 10,
  focus,
  towns = false,
  cityNames = true,
  onView,
  onBasemap,
  onFrames,
  tools,
  details,
  basemaps = true,
  geo,
  emptyNote,
  active,
  scale,
  story,
  first,
  mapPage,
  board,
  counties = false,
}: {
  /** Draw on another page's map (the color editor previews each group on its own page's). */
  mapPage?: string;
  /** A graphic's frame laid over a square map: title card, logo, key (the color editor). */
  board?: ReactNode;
  /** County lines over the data once the map is zoomed to a region. */
  counties?: boolean;
  /** Draw the legend as a numbered risk scale (1–5 bars, the level on the map lit large). */
  scale?: boolean;
  /** A ready-drawn picture of the opening view, sent with the page and shown until this map draws. */
  first?: string;
  /** What the share picture says about the map: its headline, a line and a few numbers (W5). */
  story?: Story;
  /** The legend entry drawn strongest on the map now; it is lit and the rest step back. */
  active?: string | null;
  /** What to say when the map has nothing drawn (the source's own words when it gives some). */
  emptyNote?: string | null;
  /**
   * The page's data as real geometry. On a basemap it is drawn as sharp vector layers (with
   * terrain and a tilted view) instead of a picture of the SVG; `null` means none yet.
   */
  geo?: GeoIn | null;
  /** Offer "Map" (the new basemaps) next to the flat map; off for editor previews. */
  basemaps?: boolean;
  /** Buttons laid over the map's top left corner (Multi Select, Clear). */
  tools?: ReactNode;
  /** What's picked on the map; offers "Share details?" so the picture lists them. */
  details?: MapDetail[];
  /** Draw city names when zoomed in (off for maps that label places themselves). */
  cityNames?: boolean;
  /** Hears the visible part of the canvas (zoom and pan) and the map's width on screen. */
  onView?: (v: { x: number; y: number; w: number; cssW: number }) => void;
  /** Hears whether the data sits on a real basemap (true) or the flat map (false), so a page can
   * draw light amounts more faintly where a satellite or terrain map shows through (bug 317). */
  onBasemap?: (on: boolean) => void;
  /**
   * For a page that plays pictures (the 7-day maps): on a real basemap, hears the layer that plays
   * them on the graphics chip, and leaves its own `<image>`s out of `children` (bug 454).
   */
  onFrames?: (f: Frames | null) => void;
  /** Deepest zoom (10× by default; tornado tracks go to 60×). */
  maxZoom?: number;
  /** Glides here whenever `key` changes (a picked track, say). */
  focus?: { x: number; y: number; w: number; key: string };
  /** Load small towns too, for maps that zoom far in. */
  towns?: boolean;
  /** Open framed on a part of the canvas instead of the whole country. */
  view?: { x: number; y: number; w: number };
  /** Still at first; "Zoom & pan" makes it grab-, pinch- and wheel-zoomable. */
  zoomable?: boolean;
  /**
   * The page's own data layer needs nothing that changes on every frame of a zoom (its strokes
   * are non-scaling), so the per-frame `--px` and `--zs` go on the base map and overlay only,
   * and a pinch restyles those instead of every one of thousands of shapes (Z4 a09).
   */
  steadyData?: boolean;
  /** Tap handler in canvas coordinates (975×610), with canvas units per screen pixel. */
  onTap?: (x: number, y: number, px: number) => void;
  /** Show the Download/Share buttons. */
  actions?: boolean;
  /** The page's own share card, drawn around the bare map. */
  card?: (map: Blob) => Promise<Blob>;
  title: string;
  sub?: string | null;
  legend: Swatch[];
  status: "loading" | "ready" | "error" | "empty";
  /** Download file name, without extension. */
  file: string;
  /** SVG content in canvas coordinates (975×610), drawn clipped to the US. */
  children?: ReactNode;
  /** SVG content drawn above the state lines (dots, markers). */
  overlay?: ReactNode;
}) {
  const [base, setBase] = useState<Base | null>(null);
  // Unique per map: a shared id resolves to the first map, which may sit in a hidden tab and stop clipping.
  const uid = useId().replace(/:/g, "");
  const [busy, setBusy] = useState(false);
  const svg = useRef<SVGSVGElement>(null);
  const [live, setLive] = useState(false);
  // The owner's look for this page (Admin → Maps → National maps); viewers no longer pick.
  const path = usePathname();
  const page = mapPage ?? (path.split("/")[1] || "home");
  const look = useSyncExternalStore(
    watchLook,
    () => (basemaps ? readLook(page, !!mapPage) : "flat"),
    () => "flat",
  );
  // A phone that can't run the real map gets the app's own drawing, pan and zoom included.
  const [noGl, setNoGl] = useState(false);
  const gl = look !== "flat" && basemaps && !noGl;
  // The real map is drawn, so the quick drawing over it can go (bug 462).
  const [up, setUp] = useState(false);
  // The quick drawing has the page's data on screen.
  const [drawn, setDrawn] = useState(false);
  // The real map starts right after that, or in a moment when the data is slow: its library,
  // worker and tiles are most of a second's work on a phone, and would hold the drawing back.
  const [go, setGo] = useState(false);
  const played = !!onFrames;
  useEffect(() => {
    if (!gl) return;
    if (go) {
      void warmMap();
      return;
    }
    const t = setTimeout(() => setGo(true), played ? 0 : 1500);
    return () => clearTimeout(t);
  }, [gl, go, played]);
  useEffect(() => onBasemap?.(gl), [gl, onBasemap]);
  const native = gl && geo !== undefined;
  const [pic, setPic] = useState<Warped | null>(null);
  // The page's drawing as native map layers (W10); null while it can't be (rasters) or isn't yet.
  const [vec, setVec] = useState<SvgGeo | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  const relief = useSyncExternalStore(
    watchLook,
    readRelief,
    (): Relief => "auto",
  );
  const [tilt, setTilt] = useState(false);
  const pickRelief = (v: Relief) => {
    reliefNow = v;
    try {
      if (v === "auto") localStorage.removeItem(RELIEF_KEY);
      else localStorage.setItem(RELIEF_KEY, v);
    } catch {
      /* private mode: kept until the page closes */
    }
    heard.forEach((f) => f());
  };
  const handle = useRef<GlHandle | null>(null);
  // Asking to move or tilt the map brings the real one out at once.
  const eager = useRef(false);
  const takeOver = () => {
    eager.current = true;
    setGo(true);
    if (handle.current) setUp(true);
  };
  const [withDetails, setWithDetails] = useState(false);
  // The tap handler hears the current zoom, so "near" means a few screen pixels at any zoom.
  const pxNow = useRef(1);
  const tapCb = useRef(onTap);
  useEffect(() => {
    tapCb.current = onTap;
  });
  const [tap] = useState(
    () => (x: number, y: number) => tapCb.current?.(x, y, pxNow.current),
  );
  const z = useZoom(
    svg,
    W,
    H,
    live && !gl,
    onTap ? tap : undefined,
    view,
    maxZoom,
  );
  const now = useRef({ view: z.view, jump: z.jump });
  useEffect(() => {
    now.current = { view: z.view, jump: z.jump };
  });
  useEffect(() => {
    if (!focus) return;
    let stop = () => {};
    let gone = false;
    import("./glide").then((m) => {
      if (!gone)
        stop = m.glide(now.current.view, focus, now.current.jump, H / W);
    });
    return () => {
      gone = true;
      stop();
    };
    // Only a new key moves the map.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus?.key]);
  const opened = useRef(view);
  useEffect(() => {
    const was = opened.current;
    opened.current = view;
    if (was?.x === view?.x && was?.y === view?.y && was?.w === view?.w) return;
    now.current.jump(view ?? { x: 0, y: 0, w: W });
  }, [view]);
  const [cities, setCities] = useState<City[] | null>(null);
  const deep = !gl && cityNames && zoomable && z.view.w < W / 1.4;
  useEffect(() => {
    if (!deep || cities) return;
    let off = false;
    fetch(towns ? "/api/maps/cities?n=12000" : "/api/maps/cities")
      .then((r) => (r.ok ? r.json() : []))
      .then((c: City[]) => !off && setCities(c))
      .catch(() => {});
    return () => {
      off = true;
    };
  }, [deep, cities, towns]);
  // Canvas units per screen pixel, so city names stay a readable 11px at any zoom.
  const [cssW, setCssW] = useState(360);

  // Canvas units per screen pixel: lines sized in screen pixels at any zoom. On a real basemap
  // the picture is drawn once for a phone-wide view.
  const frameVars = {
    ["--zs" as string]: gl ? 1 : z.view.w / W,
    ["--px" as string]: gl ? 2.2 : (zoomable ? z.view.w : W) / cssW,
  };
  // Z4 a09: what non-scaling strokes need: the national view in screen pixels per map unit, and
  // the zoom in half-octave steps. Both change rarely, where --px changes on every frame of a pinch.
  const band = {
    ["--nat" as string]: cssW / W,
    ["--zb" as string]: gl
      ? 1
      : 2 ** (Math.round(Math.log2(W / (zoomable ? z.view.w : W)) * 2) / 2),
  };
  const layerVars = steadyData ? frameVars : undefined;
  useEffect(() => {
    const el = svg.current;
    if (!el || !zoomable) return;
    const ro = new ResizeObserver(([e]) => setCssW(e.contentRect.width || 360));
    ro.observe(el);
    return () => ro.disconnect();
  }, [zoomable]);
  const px = z.view.w / cssW;
  useEffect(() => {
    pxNow.current = (zoomable ? z.view.w : W) / cssW;
  });
  const viewCb = useRef(onView);
  useEffect(() => {
    viewCb.current = onView;
  });
  useEffect(() => {
    if (!gl) viewCb.current?.({ x: z.view.x, y: z.view.y, w: z.view.w, cssW });
  }, [gl, z.view.x, z.view.y, z.view.w, cssW]);
  const shown =
    deep && cities
      ? pickCities(
          cities,
          { x: z.view.x, y: z.view.y, w: z.view.w, h: (z.view.w * H) / W },
          W,
          11 * px,
        )
      : [];
  const vb =
    zoomable && !gl
      ? `${z.view.x} ${z.view.y} ${z.view.w} ${(z.view.w * H) / W}`
      : `0 0 ${W} ${H}`;
  useEffect(() => {
    let live = true;
    loadBase().then(
      (b) => live && setBase(b),
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, []);

  // On a real basemap the page's own drawing (polygons, dots, rasters) is read from the hidden
  // SVG, resampled onto the map's projection and laid over it; it follows the page's changes.
  useEffect(() => {
    const el = svg.current;
    if (!gl || native || !base || status !== "ready" || !el) return;
    let gone = false;
    let timer = 0;
    let run = 0;
    const draw = async () => {
      const mine = ++run;
      try {
        // Shapes and labels go on the map as real layers: sharp, quick to switch, nothing to
        // warp. Only a drawing with rasters in it falls back to the picture.
        const { svgToGeo } = await import("./svgGeo");
        if (gone || mine !== run) return;
        const restart = settle(el);
        const k = (stage.current?.clientWidth || 360) / W;
        const g = svgToGeo(el, k);
        restart();
        if (g) {
          setVec(g);
          setPic(null);
          return;
        }
        setVec(null);
        const img = await svgImage(el, (c) => {
          [...c.children].forEach((n) => {
            if (n.tagName !== "defs" && !n.hasAttribute("data-layer"))
              n.remove();
          });
        });
        if (gone || mine !== run) return;
        // The warp only runs under a basemap, so it loads then.
        const { warpAlbers } = await import("@/lib/map/albersWarp");
        if (gone || mine !== run) return;
        const low = document.documentElement.dataset.tier === "low";
        const w = warpAlbers(
          img,
          W * (low ? 2 : PIC_K),
          H * (low ? 2 : PIC_K),
          {
            width: low ? 1600 : 2400,
          },
        );
        if (!gone && mine === run) setPic(w);
      } catch {
        /* the page redrew mid-read: the next change tries again */
      }
    };
    const mo = new MutationObserver(() => {
      clearTimeout(timer);
      timer = window.setTimeout(draw, 120);
    });
    mo.observe(el, {
      subtree: true,
      childList: true,
      attributes: true,
      characterData: true,
    });
    void draw();
    return () => {
      gone = true;
      clearTimeout(timer);
      mo.disconnect();
    };
  }, [gl, native, base, status]);

  const save = async (share: boolean) => {
    if (!svg.current) return;
    setBusy(true);
    try {
      // Drawn fresh for the picture, on the basemap this page is set to (W5).
      const { nationalCard, nationalMap, viewBox } =
        await import("./nationalShare");
      const box = view && viewBox(view);
      const paper = readLook(page, !!mapPage);
      const map: NationalCard["map"] =
        paper !== "flat"
          ? {
              style: paper,
              vec: native
                ? null
                : (await import("./svgGeo")).svgToGeo(
                    svg.current,
                    720 / (box ? view!.w : 975),
                  ),
              geo: native ? (geo ?? null) : null,
              pic: native ? null : pic,
              tilt: gl && tilt,
              bounds: box || undefined,
            }
          : { flat: await svgImage(svg.current) };
      const blob = card
        ? await card(
            await new Promise<Blob>((ok, no) =>
              nationalMap(map).then(
                (c) =>
                  c.toBlob(
                    (b) => (b ? ok(b) : no(new Error("empty"))),
                    "image/png",
                  ),
                no,
              ),
            ),
          )
        : await nationalCard({
            title,
            sub: sub ?? null,
            legend,
            scale: !!scale,
            active: active ?? null,
            story,
            details: withDetails ? details : undefined,
            map,
          });
      const name = `${file}.png`;
      const f = new File([blob], name, { type: "image/png" });
      if (share && navigator.canShare?.({ files: [f] })) {
        await navigator.share({ files: [f], title });
      } else {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 4000);
      }
    } catch {
      /* the user closed the share sheet */
    } finally {
      setBusy(false);
    }
  };

  return (
    <figure className={s.frame}>
      <figcaption className={board ? "sr-only" : s.cap}>
        <span className={s.title}>
          {/* A range such as "1–3" stays on one line, and no line starts with a dot. */}
          {title
            .replaceAll(" · ", "\u00a0· ")
            .split(/(\d+–\d+)/)
            .map((q, i) =>
              i % 2 ? (
                <span key={i} className="whitespace-nowrap">
                  {q}
                </span>
              ) : (
                q
              ),
            )}
        </span>
        {sub && <span className={s.sub}>Valid {sub}</span>}
      </figcaption>
      {native && (
        <div className={s.looks}>
          <label className={s.looks}>
            <span>3D terrain</span>
            <select
              value={relief}
              onChange={(e) => {
                const v = e.target.value;
                if (v === "on" || v === "off" || v === "auto") pickRelief(v);
              }}
            >
              <option value="auto">Auto</option>
              <option value="on">On</option>
              <option value="off">Off</option>
            </select>
          </label>
          <button
            type="button"
            aria-pressed={tilt}
            onClick={() => {
              setTilt(!tilt);
              if (!tilt) {
                setLive(true);
                takeOver();
              }
            }}
          >
            Tilt
          </button>
        </div>
      )}
      <div className={`${s.stage} ${board ? s.square : ""}`} ref={stage}>
        {tools && <div className={s.tools}>{tools}</div>}
        <svg
          ref={svg}
          data-view={view ? `${view.x} ${view.y} ${view.w}` : undefined}
          viewBox={vb}
          preserveAspectRatio={board ? "xMidYMid slice" : undefined}
          xmlns="http://www.w3.org/2000/svg"
          className={`${s.svg} ${onTap ? s.picker : ""} ${live ? s.live : ""} ${gl ? s.off : ""}`}
          style={steadyData ? band : { ...frameVars, ...band }}
          {...(zoomable && !gl ? z.handlers : {})}
          aria-hidden={gl || undefined}
          onClick={(e) => {
            const el = svg.current;
            const m = el?.getScreenCTM();
            if (gl || live || !onTap || !el || !m) return;
            const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(
              m.inverse(),
            );
            onTap(p.x, p.y, pxNow.current);
          }}
          role="img"
          aria-label={`${title} map of the United States`}
        >
          <defs>
            <radialGradient id={`${uid}-sea`} cx="50%" cy="40%" r="75%">
              <stop offset="0" stopColor="var(--surface)" />
              <stop offset="1" stopColor="var(--bg)" />
            </radialGradient>
            {base && (
              <clipPath id={`${uid}-nation`}>
                <path d={base.nation} />
              </clipPath>
            )}
          </defs>
          <rect width={W} height={H} fill={`url(#${uid}-sea)`} />
          {base && !native && (
            <>
              <path d={base.nation} className={s.land} style={layerVars} />
              <g
                clipPath={`url(#${uid}-nation)`}
                className={s.data}
                data-layer="data"
                key={title}
              >
                {children}
              </g>
              <g className={s.states} style={layerVars}>
                {base.states.map((st) => (
                  <path key={st.id} d={st.d} />
                ))}
              </g>
              <path d={base.nation} className={s.glow} style={layerVars} />
              <path d={base.nation} className={s.outline} style={layerVars} />
              <g className={s.labels} style={layerVars}>
                {base.labels.map((l) => (
                  <text key={l.abbr} x={l.x} y={l.y}>
                    {l.abbr}
                  </text>
                ))}
              </g>
              {shown.length > 0 && (
                <g className={s.cities} style={layerVars} aria-hidden>
                  {shown.map(([name, x, y]) => (
                    <g
                      key={`${name}${x}`}
                      transform={`translate(${x} ${y}) scale(${px})`}
                    >
                      <circle r={2.2} />
                      <text x={4.5}>{name}</text>
                    </g>
                  ))}
                </g>
              )}
              <g data-layer="overlay" style={layerVars}>
                {overlay}
              </g>
            </>
          )}
          <text x="18" y={H - 16} className={s.mark}>
            WEATHER.SSWX.SPACE
          </text>
        </svg>
        {first && !noGl && !drawn && !up && (
          // eslint-disable-next-line @next/next/no-img-element -- an SVG the page preloads
          <img
            src={first}
            alt=""
            className={s.first}
            fetchPriority="high"
            data-first
          />
        )}
        {gl && (base || !onFrames) && (
          <div className={`${s.gl} ${native && tilt ? s.tall : ""}`}>
            {go && (
              <UsGl
                style={look as StyleId}
                page={page}
                label={`${title} map of the United States`}
                picture={status === "ready" && !native ? pic : null}
                vec={status === "ready" && !native ? vec : null}
                geo={native ? (status === "ready" ? geo : null) : undefined}
                relief={
                  relief === "on" ||
                  (relief === "auto" &&
                    document.documentElement.dataset.tier !== "low")
                }
                tilt={tilt}
                live={live}
                maxZoom={maxZoom}
                view={view}
                focus={focus}
                onTap={onTap}
                onView={onView}
                onHandle={(h) => {
                  handle.current = h;
                  if (h && eager.current) setUp(true);
                }}
                nation={base?.nation}
                counties={counties}
                bare={!!board}
                onFrames={onFrames}
                waiting={!native && status === "ready" && !vec && !pic}
                onPainted={setUp}
                onFail={() => setNoGl(true)}
              />
            )}
            {!onFrames && (vec || !pic) && (
              <QuickMap
                base={base}
                geo={native && status === "ready" ? geo : null}
                vec={!native && status === "ready" ? vec : null}
                style={look as StyleId}
                box={focus ?? view}
                gone={up}
                waits={!!first}
                onDrawn={() => {
                  setDrawn(true);
                  setGo(true);
                }}
                onTap={onTap}
              />
            )}
          </div>
        )}
        {board}
        {zoomable && base && (
          <div className={s.zoom}>
            {live ? (
              <>
                <button
                  onClick={gl ? () => handle.current?.zoomIn() : z.zoomIn}
                  aria-label="Zoom in"
                >
                  <Plus aria-hidden />
                </button>
                <button
                  onClick={gl ? () => handle.current?.zoomOut() : z.zoomOut}
                  aria-label="Zoom out"
                >
                  <Minus aria-hidden />
                </button>
                {(gl || z.zoomed) && (
                  <button
                    onClick={gl ? () => handle.current?.reset() : z.reset}
                    aria-label="Whole country"
                  >
                    <Scan aria-hidden />
                  </button>
                )}
                <button
                  className={s.zoomDone}
                  onClick={() => setLive(false)}
                  aria-label="Done moving the map"
                >
                  <Check aria-hidden /> Done
                </button>
              </>
            ) : (
              <button
                className={s.zoomGrab}
                onClick={() => {
                  setLive(true);
                  takeOver();
                }}
              >
                <Hand aria-hidden /> Zoom &amp; pan
              </button>
            )}
          </div>
        )}
        {!(first && !noGl && status !== "error") &&
          (status === "loading" ||
            !base ||
            (gl && !native && status === "ready" && !pic && !vec)) && (
            <div className={s.loading} aria-label="Loading map" />
          )}
        {status === "error" && (
          <p className={s.note}>
            NOAA&apos;s map service isn&apos;t answering right now.
          </p>
        )}
        {status === "empty" && (
          <p className={s.note}>
            {emptyNote || "Nothing in effect on this map."}
          </p>
        )}
      </div>
      {legend.length > 0 && scale && (
        <RiskScale legend={legend} active={active} />
      )}
      {legend.length > 0 && !scale && (
        <ul className={s.legend} data-active={active ? "" : undefined}>
          {legend.map((l) => (
            <li
              key={l.label}
              className={active === l.label ? s.on : undefined}
              style={{ color: active === l.label ? l.color : undefined }}
            >
              <i
                style={
                  l.outline
                    ? {
                        background: "transparent",
                        boxShadow: `inset 0 0 0 2px ${l.color}`,
                      }
                    : { background: l.color }
                }
              />
              {l.label}
            </li>
          ))}
        </ul>
      )}
      {actions && details && details.length > 0 && (
        <button
          type="button"
          className={s.detailsToggle}
          aria-pressed={withDetails}
          onClick={() => setWithDetails(!withDetails)}
        >
          <Check className="size-4" aria-hidden /> Share details?
        </button>
      )}
      {actions && (
        <div className={s.actions}>
          <Button
            onClick={() => save(false)}
            disabled={
              busy || status !== "ready" || (gl && !native && !pic && !vec)
            }
          >
            <Download className="size-4" aria-hidden /> Download PNG
          </Button>
          <Button
            onClick={() => save(true)}
            disabled={
              busy || status !== "ready" || (gl && !native && !pic && !vec)
            }
          >
            <Share2 className="size-4" aria-hidden /> Share
          </Button>
        </div>
      )}
    </figure>
  );
}

/** "Severe risk level" bars, numbered, with the level on the map lit and named. */
function RiskScale({
  legend,
  active,
}: {
  legend: Swatch[];
  active?: string | null;
}) {
  const thunder = legend.find((l) => /thunder/i.test(l.label));
  const rest = legend.filter((l) => l !== thunder);
  // The intensity maps start with the plain risk area, which has no number of its own.
  const numbered = rest.filter((l) => /\d/.test(l.label)).length;
  const steps = rest.map((l, i) => {
    const m = l.label.match(/(\d+)\s*(?:·\s*(.+))?$/);
    return {
      ...l,
      n: m ? m[1] : numbered ? "" : String(i + 1),
      name: m ? (m[2] ?? "") : l.label,
    };
  });
  return (
    <div className={s.scaleKey}>
      <div className={s.scaleHead}>
        <span>
          {rest.some((l) => /^intensity/i.test(l.label))
            ? "Intensity level"
            : "Severe risk level"}
        </span>
        {thunder && (
          <span className={s.tKey}>
            <i style={{ borderColor: thunder.color }} />
            Thunderstorms
          </span>
        )}
      </div>
      <ol className={s.scale} data-active={active ? "" : undefined}>
        {steps.map((l) => {
          const on = active === l.label;
          return (
            <li
              key={l.label}
              className={on ? s.on : undefined}
              style={{ ["--c" as string]: l.color }}
            >
              <i />
              <span>
                {(l.n || !on) && <b>{l.n || "Area"}</b>}
                {on && (
                  <small>{l.name || `of ${numbered || steps.length}`}</small>
                )}
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
