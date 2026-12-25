"use client";

import {
  Suspense,
  createElement,
  lazy,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useEffectEvent,
  useState,
  type ComponentType,
  type LazyExoticComponent,
} from "react";
import dynamic from "next/dynamic";
import Link from "@/components/IntentLink";
import type { MapCtl, ReadyMap } from "@/features/map/WeatherMap";
import type { MapProvider } from "@/features/map/provider";
import { savedStyle, type StyleId } from "@/features/map/styles/types";
import {
  DEFAULT_TRANSITION,
  MAX_WIDGETS,
  SLOTS,
  SLOT_ORDER,
  fitOf,
  placeFor,
  sizeOf,
  spotXY,
  type SizeId,
  type SlotId,
  type TransitionId,
  type TvSettings,
  type TvView,
  type WidgetPos,
} from "@/lib/tv/settings";
import { tvVars } from "@/lib/tv/colors";
import { boxAt, busyBoxes, costAt, snapTo, solve, type Box } from "./layout";
import {
  mapArea,
  SceneContext,
  feed,
  useColors,
  useFeed,
  type SceneCtx,
  type SceneDef,
  type SceneTitle,
  type Tier,
  type TvMap,
} from "./core";
import { SCENES, SCENE_BY_ID, sceneData, sceneOpt } from "./scenes";
import { WIDGETS } from "./widgets";
import { Tickers, type TvAlert } from "./Ticker";
import { Stinger, type StingerApi } from "./stinger/Stinger";
import { ShareButton } from "./Share";
import { DEFAULT_KIT } from "@/lib/social/kit";
import { installCapture } from "./capture";
import s from "./Tv.module.css";

const WeatherMap = dynamic(
  () => import("@/features/map/WeatherMap").then((m) => m.WeatherMap),
  { ssr: false },
);

const LAZY = new Map<string, LazyExoticComponent<ComponentType>>(
  SCENES.map((d) => [d.id, lazy(d.load)]),
);

type Item = {
  def: SceneDef;
  secs: number;
  opt: Record<string, string | number | boolean>;
};

/** The screens in the owner's order (Admin → Weather Center TV), new ones appended. */
export function playlist(
  settings: TvSettings,
  tier: Tier,
  only?: string[],
): Item[] {
  const set = new Map(settings.scenes.map((x) => [x.id, x]));
  const ids = [
    ...settings.scenes.map((x) => x.id),
    ...SCENES.map((x) => x.id).filter((id) => !set.has(id)),
  ];
  const out: Item[] = [];
  for (const id of ids) {
    const def = SCENE_BY_ID.get(id);
    if (!def) continue;
    const cfg = set.get(id);
    if (def.social && !only) continue;
    if (only ? !only.includes(id) : cfg ? !cfg.on : !!def.off) continue;
    if (def.heavy && tier === "low" && !only) continue;
    out.push({
      def,
      secs: cfg?.secs ?? def.secs,
      opt: { ...sceneOpt(id), ...(cfg?.opt ?? {}) },
    });
  }
  return out;
}

function shuffled<T>(a: T[], avoid?: T): T[] {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [b[i], b[j]] = [b[j], b[i]];
  }
  if (b.length > 1 && b[0] === avoid) [b[0], b[1]] = [b[1], b[0]];
  return b;
}

const placeStyle = (p: WidgetPos) => {
  const { x, y, scale } = spotXY(p);
  return {
    left: `${x}%`,
    top: `${y}%`,
    transform: `translate(-${x}%, -${y}%) scale(${scale})`,
    transformOrigin: `${x}% ${y}%`,
  };
};

type Props = {
  settings: TvSettings;
  /** "full": the /tv page; "embed": the homepage card. */
  mode?: "full" | "embed";
};

/**
 * Weather Center TV: one shared 3D map for every map screen (layers swap under a transition,
 * the camera drifts), screens that load only when they play, two tickers and pinned widgets.
 */
/** Messages between the admin editor and a TV preview inside it (same origin only). */
type EditMsg =
  | { t: "settings"; settings: TvSettings }
  | { t: "scene"; id: string }
  | { t: "view-mode"; on: boolean }
  | { t: "get-view" }
  | { t: "select"; id: string | null };

/** What the editor's preview reports about the screen in it (spots and where widgets went). */
export type LayoutReport = {
  scene: string;
  size: SizeId;
  /** Widget id → the spot it asked for and the spot it got (null: dragged by hand). */
  spots: Record<string, { want: SlotId | null; got: SlotId | null }>;
  /** Widgets that didn't fit (more than four on this screen). */
  over: string[];
};

/** The headline's words; in "Ohio|Rain Total" the words after the bar take the accent (the two-tone plate). */
function headWords(t: string): [string, boolean][] {
  const [lead, ...tail] = t.split("|");
  const words = (x: string, accent: boolean) =>
    x
      .split(" ")
      .filter(Boolean)
      .map((w): [string, boolean] => [w, accent]);
  return [...words(lead, false), ...words(tail.join(" "), true)];
}

export function Tv({ settings: given, mode = "full" }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  const pictureEl = useRef<HTMLDivElement>(null);
  // The admin editor's unsaved settings, while this TV is its preview (?edit=1).
  const [draft, setDraft] = useState<TvSettings | null>(null);
  const settings = draft ?? given;
  const [size, setSize] = useState<SizeId>("wide");
  const [viewMode, setViewMode] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  // The widget being dragged and the set spot under the finger (the widget itself moves
  // without a render, so dragging stays smooth).
  const [drag, setDrag] = useState<{ id: string; near: SlotId | null } | null>(
    null,
  );
  // Where each widget ended up on this screen, after moving off covered spots.
  const [moved, setMoved] = useState<Record<string, SlotId>>({});
  const [laid, setLaid] = useState("");
  const [free, setFree] = useState<Partial<Record<SlotId, boolean>>>({});
  const wEls = useRef(new Map<string, HTMLDivElement>());
  const sceneEl = useRef<HTMLDivElement>(null);
  const titleEl = useRef<HTMLElement>(null);
  const stinger = useRef<StingerApi>(null);
  // The owner's TV colors (Admin → Weather Center TV → Colors) as the frame's CSS variables.
  const colors = useColors();
  const [tier, setTier] = useState<Tier>("mid");
  const [portrait, setPortrait] = useState(false);
  const [calm, setCalm] = useState(false);
  const [params, setParams] = useState<{
    only?: string[];
    obs: boolean;
    kiosk: boolean;
    embed?: boolean;
    t?: TransitionId;
    secs?: number;
    noWidgets?: boolean;
    /** Widgets shown whatever the settings say (`?w=a,b`, previews). */
    force?: string[];
    /** The admin editor's preview: widgets drag, the map can be framed. */
    edit?: boolean;
    /** `?fit=facebook` and the like: the picture held at that exact shape. */
    fit?: number;
    /** `?clean=1` (Share pages): the screen alone — its title and legend, no tickers, widgets or TV chrome. */
    clean?: boolean;
    /** `?o.days=14&o.state=OK` and the like: options for a single screen (Share pages). */
    opt?: Record<string, string | number>;
  }>({
    obs: false,
    kiosk: false,
  });
  // `?base=storm-gray` (Jay's Social Corner, the render server): the map starts on that
  // basemap, so picking a map reloads the screen cleanly instead of swapping styles under it.
  const [base] = useState<StyleId | undefined>(() => {
    if (typeof window === "undefined" || mode !== "full") return undefined;
    const b = new URLSearchParams(location.search).get("base");
    return savedStyle(b) ?? undefined;
  });
  // A screen that draws its own 3D scenery picks the map engine, and a film a map without hills:
  // both have to be known before the map starts.
  const [asks] = useState<SceneDef | undefined>(() => {
    if (typeof window === "undefined" || mode !== "full") return undefined;
    const one = new URLSearchParams(location.search).get("scene");
    return one ? SCENE_BY_ID.get(one) : undefined;
  });
  const [list, setList] = useState<Item[]>([]);
  const [pos, setPos] = useState(0);
  const [titles, setTitles] = useState<Record<string, Partial<SceneTitle>>>({});
  const [map, setMap] = useState<{
    m: TvMap;
    ctl: MapCtl;
    provider: MapProvider;
  } | null>(null);
  const [visible, setVisible] = useState(mode === "full");
  const [idle, setIdle] = useState(false);
  // The current screen's "drawn" signal (a mutable box, read only from callbacks).
  const [doneBox] = useState(() => {
    const b = {
      fn: () => {},
      drawn: false,
      /** The screen has drawn (Jay's Social Corner waits for it before making a file). */
      mark: () => {
        b.drawn = true;
        b.fn();
      },
    };
    return b;
  });

  // Device, orientation, motion preference and the URL's options.
  useEffect(() => {
    const t = (document.documentElement.dataset.tier as Tier) || "mid";
    const q = new URLSearchParams(location.search);
    const only =
      mode === "full"
        ? (q.get("scene") ?? q.get("scenes") ?? "")
            .split(",")
            .map((x) => x.trim())
            .filter((x) => SCENE_BY_ID.has(x))
        : [];
    const tr = q.get("t");
    const clean = mode === "full" && q.get("clean") === "1";
    const opt: Record<string, string | number> = {};
    for (const [k, v] of q)
      if (/^o\.[a-z]{1,12}$/i.test(k) && /^[\w .,:-]{1,40}$/.test(v))
        opt[k.slice(2)] = /^-?\d+(\.\d+)?$/.test(v) ? Number(v) : v;
    queueMicrotask(() => {
      setTier(t);
      setCalm(matchMedia("(prefers-reduced-motion: reduce)").matches);
      setParams({
        only: only.length ? only : undefined,
        obs: mode === "full" && q.get("mode") === "obs",
        // ?embed=1 is the embed code's address: no controls, a small link back to the TV.
        kiosk:
          mode === "full" &&
          (clean || q.get("kiosk") === "1" || q.get("embed") === "1"),
        embed: mode === "full" && q.get("embed") === "1",
        t: tr && /^[a-z]+$/.test(tr) ? (tr as TransitionId) : undefined,
        // Admin previews: a short time per screen, and no widgets (the editor draws its own).
        secs:
          mode === "full" && Number(q.get("secs")) >= 3
            ? Math.min(600, Number(q.get("secs")))
            : undefined,
        noWidgets: mode === "full" && (clean || q.get("widgets") === "0"),
        force:
          mode === "full" && q.get("w")
            ? q.get("w")!.split(",").filter(Boolean)
            : undefined,
        edit:
          mode === "full" && q.get("edit") === "1" && window.parent !== window,
        fit: mode === "full" ? fitOf(q.get("fit"))?.ar : undefined,
        clean,
        opt: Object.keys(opt).length ? opt : undefined,
      });
    });
  }, [mode]);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      const { width, height } = e.contentRect;
      setPortrait(width < height);
      if (height > 0) setSize(sizeOf(width / height));
    });
    ro.observe(el);
    let io: IntersectionObserver | null = null;
    if (mode === "embed") {
      io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), {
        threshold: 0.15,
      });
      io.observe(el);
    }
    return () => {
      ro.disconnect();
      io?.disconnect();
    };
  }, [mode]);

  // The admin editor's preview: take its draft settings, switch screens, frame the map.
  const post = useCallback(
    (m: object) =>
      window.parent.postMessage({ sswx: "tv", ...m }, location.origin),
    [],
  );
  const mapRef = useRef<TvMap | null>(null);
  const onEdit = useEffectEvent((e: MessageEvent) => {
    if (e.origin !== location.origin || e.source !== window.parent) return;
    const d = e.data as { sswx?: string } & EditMsg;
    if (d?.sswx !== "tv") return;
    if (d.t === "settings") setDraft(d.settings);
    else if (d.t === "scene" && SCENE_BY_ID.has(d.id)) {
      setParams((p) => ({ ...p, only: [d.id] }));
    } else if (d.t === "view-mode") setViewMode(d.on);
    else if (d.t === "select") setPicked(d.id);
    else if (d.t === "get-view") {
      const m = mapRef.current;
      if (!m) return;
      const c = m.getCenter();
      const view: TvView = {
        center: [c.lng, c.lat],
        zoom: m.getZoom(),
        pitch: Math.round(m.getPitch()),
        bearing: Math.round(m.getBearing()),
      };
      post({ t: "view", view });
    }
  });
  useEffect(() => {
    if (!params.edit) return;
    const fn = (e: MessageEvent) => onEdit(e);
    addEventListener("message", fn);
    post({ t: "ready" });
    return () => removeEventListener("message", fn);
  }, [params.edit, post]);
  useEffect(() => {
    if (params.edit) post({ t: "size", size });
  }, [params.edit, size, post]);

  // Build the playlist (shuffled per cycle when the owner asks for it). Edits that leave the
  // playlist as it was (a widget moved in the editor) keep the screen playing undisturbed.
  const sig = useRef("");
  useEffect(() => {
    const base = playlist(settings, tier, params.only).map((x) => ({
      ...x,
      // A clean share page holds its one screen instead of replaying it.
      secs: params.secs ?? (params.clean && params.only ? 600 : x.secs),
      opt: {
        ...x.opt,
        ...(params.only ? params.opt : undefined),
        // Screens frame themselves whole (e.g. globes) on a clean share page.
        ...(params.clean ? { clean: 1 } : undefined),
      },
    }));
    const key = JSON.stringify([
      settings.shuffle,
      base.map((x) => [x.def.id, x.secs, x.opt]),
    ]);
    if (key === sig.current) return;
    sig.current = key;
    queueMicrotask(() => {
      setList(settings.shuffle && !params.only ? shuffled(base) : base);
      setPos(0);
    });
  }, [settings, tier, params.only, params.secs, params.clean, params.opt]);

  // Full screen page: keep the screen awake and hide the cursor when idle.
  useEffect(() => {
    if (mode !== "full") return;
    let lock: { release: () => Promise<void> } | null = null;
    const nav = navigator as unknown as {
      wakeLock?: { request: (t: string) => Promise<typeof lock> };
    };
    const ask = () =>
      !document.hidden &&
      nav.wakeLock
        ?.request("screen")
        .then((l) => (lock = l))
        .catch(() => {});
    ask();
    document.addEventListener("visibilitychange", ask);
    let t = setTimeout(() => setIdle(true), 3000);
    const wake = () => {
      setIdle(false);
      clearTimeout(t);
      t = setTimeout(() => setIdle(true), 3000);
    };
    window.addEventListener("pointermove", wake);
    window.addEventListener("pointerdown", wake);
    return () => {
      void lock?.release().catch(() => {});
      document.removeEventListener("visibilitychange", ask);
      window.removeEventListener("pointermove", wake);
      window.removeEventListener("pointerdown", wake);
      clearTimeout(t);
    };
  }, [mode]);

  const cur = list.length ? list[pos % list.length] : null;
  const nextItem = list.length ? list[(pos + 1) % list.length] : null;

  // Preload the next screen's code at once and its data a few seconds in (so this screen's
  // own loading goes first): it opens already drawn.
  useEffect(() => {
    if (!nextItem) return;
    void nextItem.def.load();
    const t = setTimeout(() => {
      for (const u of sceneData(nextItem.def.id, nextItem.opt))
        feed(u).catch(() => {});
    }, 3000);
    return () => clearTimeout(t);
  }, [nextItem]);

  const transitionFor = useCallback(
    (n: number): TransitionId => {
      if (params.t) return params.t;
      if (settings.transition !== "mix") return settings.transition;
      const mix = settings.mix.length ? settings.mix : [DEFAULT_TRANSITION];
      return mix[n % mix.length];
    },
    [params.t, settings.transition, settings.mix],
  );

  // The scene clock: after a screen's time, play a transition and swap under it.
  const step = useRef(0);
  useEffect(() => {
    if (!cur || !visible || list.length === 0) return;
    if (list.length === 1 && !params.t) return;
    let gone = false;
    let timer: ReturnType<typeof setTimeout>;
    const arm = (ms: number) => {
      timer = setTimeout(async () => {
        if (gone) return;
        if (document.hidden) return arm(4000);
        // A film that loads before it plays gets its turn in full.
        const left = window.__sswxStory?.left() ?? 0;
        if (left > 250) return arm(Math.min(60_000, left));
        const n = step.current++;
        const nxt = list[(pos + 1) % list.length];
        await stinger.current?.play(
          transitionFor(n),
          (titles[nxt.def.id]?.title ?? nxt.def.title).replace("|", " "),
          async () => {
            const ready = new Promise<void>((res) => {
              doneBox.fn = res;
              setTimeout(res, 1500);
            });
            setTitles({});
            if (
              settings.shuffle &&
              !params.only &&
              (pos + 1) % list.length === 0
            ) {
              setList((l) => shuffled(l, l[l.length - 1]));
              setPos(0);
            } else setPos((p) => p + 1);
            await ready;
          },
        );
      }, ms);
    };
    arm(cur.secs * 1000);
    return () => {
      gone = true;
      clearTimeout(timer);
    };
    // A new position re-arms the clock; titles are read when it fires.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pos, list, visible, transitionFor]);

  // The map pane changes size between screens; tell the map.
  // A page opened on one screen that shows no map (a Social Corner video) hides the map pane from
  // the first frame, not only once the screen has loaded: a slow feed used to leave the map behind
  // an empty picture.
  const asked =
    params.only?.length === 1
      ? mapArea(SCENE_BY_ID.get(params.only[0]), params.opt?.look)
      : undefined;
  const rect = params.obs
    ? "none"
    : (mapArea(cur?.def, cur?.opt.look) ?? asked ?? "full");
  useEffect(() => {
    if (!map) return;
    const r = requestAnimationFrame(() => {
      try {
        map.m.resize();
      } catch {
        /* map gone */
      }
    });
    return () => cancelAnimationFrame(r);
  }, [rect, map, portrait]);

  const { data: warn } = useFeed<{ items: (TvAlert & { rank?: number })[] }>(
    visible ? "/api/warnings" : null,
    120_000,
  );
  const alerts = useMemo(
    () =>
      [...(warn?.items ?? [])]
        .sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99))
        .slice(0, 40),
    [warn],
  );

  const onReady = ({ map: m, ctl, provider }: ReadyMap) => {
    if (document.documentElement.dataset.tier === "high" && !asks?.flat)
      ctl.terrain(true);
    // Keep the map credit small (the "i" stays on screen, as the tile licenses ask).
    root.current
      ?.querySelector(".maplibregl-compact-show")
      ?.classList.remove("maplibregl-compact-show");
    mapRef.current = m as unknown as TvMap;
    setMap({ m: m as unknown as TvMap, ctl, provider });
  };

  // A clean share page hands the Social Corner a way to ask for pixels.
  useEffect(() => {
    if (!params.clean || !map || !root.current) return;
    return installCapture({
      root: root.current,
      picture: () => pictureEl.current,
      map: map.m,
      ctl: map.ctl,
      drawn: () => doneBox.drawn,
      kit: given.brand ?? DEFAULT_KIT,
    });
  }, [params.clean, map, doneBox, given.brand]);

  const ctx: SceneCtx | null = useMemo(() => {
    if (!cur) return null;
    const id = cur.def.id;
    return {
      id,
      map: map?.m ?? null,
      ctl: map?.ctl ?? null,
      provider: map?.provider ?? null,
      ready: !!map && mapArea(cur.def, cur.opt.look) !== "none",
      secs: cur.secs,
      opt: cur.opt,
      portrait,
      tier,
      calm,
      settings,
      view: (() => {
        const sc = settings.scenes.find((x) => x.id === id);
        return sc?.views?.[size] ?? sc?.view;
      })(),
      editing: viewMode,
      done: () => doneBox.mark(),
      title: (t) =>
        setTitles((all) => ({ ...all, [id]: { ...all[id], ...t } })),
    };
  }, [cur, map, portrait, tier, calm, settings, doneBox, viewMode, size]);

  // This screen's widgets, at most four, in the owner's order (newest last, so a widget just
  // added is the one that moves when its spot is taken).
  const sceneId = cur?.def.id;
  const { placed, over } = useMemo(() => {
    if (params.noWidgets) return { placed: [], over: [] as string[] };
    const saved = new Map(settings.widgets.map((w) => [w.id, w]));
    const rank = new Map(settings.widgets.map((w, i) => [w.id, i]));
    const all = WIDGETS.filter(
      (w) =>
        params.force?.includes(w.id) ||
        ((saved.get(w.id)?.on ?? w.on) && !(w.heavy && tier === "low")),
    )
      .map((w) => {
        const set = saved.get(w.id) ?? { id: w.id, on: true, pos: w.pos };
        const spot = params.force?.includes(w.id)
          ? set.pos
          : placeFor(set, sceneId, size);
        return { def: w, spot };
      })
      .filter((x): x is { def: (typeof WIDGETS)[number]; spot: WidgetPos } =>
        Boolean(x.spot),
      )
      .sort(
        (a, b) =>
          (rank.get(a.def.id) ?? 999) - (rank.get(b.def.id) ?? 999) ||
          WIDGETS.indexOf(a.def) - WIDGETS.indexOf(b.def),
      );
    return {
      placed: all.slice(0, MAX_WIDGETS),
      over: all.slice(MAX_WIDGETS).map((x) => x.def.id),
    };
  }, [settings.widgets, tier, params.force, params.noWidgets, sceneId, size]);
  const layoutKey = `${sceneId}@${size}@${pos}`;

  // Measure what this screen draws and move widgets off covered or taken spots. Runs as the
  // screen settles (its cards slide in), on resize, and whenever a widget changes size.
  const relayout = useEffectEvent(() => {
    const lay = layer.current;
    if (!lay || !placed.length) {
      setLaid(layoutKey);
      return;
    }
    const L = lay.getBoundingClientRect();
    if (L.width < 10) return;
    const busy = busyBoxes([sceneEl.current, titleEl.current], L);
    const boxOf = (id: string): Box | null => {
      const el = wEls.current.get(id);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.left - L.left, y: r.top - L.top, w: r.width, h: r.height };
    };
    const wants = placed
      .map(({ def, spot }) => ({
        id: def.id,
        slot: spot.slot ?? null,
        box: boxOf(def.id),
      }))
      .filter((w): w is { id: string; slot: SlotId | null; box: Box } =>
        Boolean(w.box && w.box.w > 0),
      );
    const got = solve(wants, busy, SLOT_ORDER[size], L.width, L.height);
    setMoved((m) => (JSON.stringify(m) === JSON.stringify(got) ? m : got));
    setLaid(layoutKey);
    if (params.edit) {
      // Which spots the picked widget would fit on (for the targets drawn over the preview).
      const me = wants.find((w) => w.id === picked);
      if (me) {
        const others = wants
          .filter((w) => w.id !== me.id)
          .map((w) =>
            w.slot
              ? boxAt(got[w.id] ?? w.slot, w.box.w, w.box.h, L.width, L.height)
              : w.box,
          );
        setFree(
          Object.fromEntries(
            SLOTS.map((sl) => [
              sl.id,
              costAt(
                sl.id,
                me.box.w,
                me.box.h,
                busy,
                others,
                L.width,
                L.height,
              ) === 0,
            ]),
          ),
        );
      }
      post({
        t: "layout",
        report: {
          scene: sceneId ?? "",
          size,
          over,
          spots: Object.fromEntries(
            placed.map(({ def, spot }) => [
              def.id,
              {
                want: spot.slot ?? null,
                got: spot.slot ? (got[def.id] ?? spot.slot) : null,
              },
            ]),
          ),
        } satisfies LayoutReport,
      });
    }
  });
  useEffect(() => {
    queueMicrotask(() => setMoved({}));
    const ts = [150, 700, 1600, 3200].map((ms) => setTimeout(relayout, ms));
    return () => ts.forEach(clearTimeout);
  }, [layoutKey, placed]);
  useEffect(() => {
    const lay = layer.current;
    if (!lay) return;
    let t: ReturnType<typeof setTimeout>;
    const ro = new ResizeObserver(() => {
      clearTimeout(t);
      t = setTimeout(relayout, 200);
    });
    ro.observe(lay);
    for (const el of wEls.current.values()) ro.observe(el);
    return () => {
      ro.disconnect();
      clearTimeout(t);
    };
  }, [placed]);
  useEffect(() => {
    if (params.edit) relayout();
  }, [picked, params.edit]);
  // A widget that moves after it has shown fades in at its new spot.
  const lastMoved = useRef<Record<string, SlotId>>({});
  useEffect(() => {
    const before = lastMoved.current;
    lastMoved.current = moved;
    for (const [id, slot] of Object.entries(moved))
      if (before[id] && before[id] !== slot)
        wEls.current
          .get(id)
          ?.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 420 });
  }, [moved]);

  // Editor preview: drag a widget. It follows the finger without re-rendering the TV; let go
  // near a set spot to snap onto it, anywhere else to keep it exactly there.
  const grab = (id: string, scale: number) => (e: React.PointerEvent) => {
    const box = layer.current?.getBoundingClientRect();
    const el = e.currentTarget as HTMLDivElement;
    if (!params.edit || !box) return;
    e.preventDefault();
    el.setPointerCapture(e.pointerId);
    setPicked(id);
    post({ t: "select", id });
    const pct = (ev: { clientX: number; clientY: number }) => ({
      x:
        Math.round(
          Math.min(
            100,
            Math.max(0, ((ev.clientX - box.left) / box.width) * 100),
          ) * 10,
        ) / 10,
      y:
        Math.round(
          Math.min(
            100,
            Math.max(0, ((ev.clientY - box.top) / box.height) * 100),
          ) * 10,
        ) / 10,
    });
    const start = pct(e);
    let last = start;
    let near: SlotId | null = null;
    let moving = false;
    const move = (ev: PointerEvent) => {
      last = pct(ev);
      if (!moving && Math.hypot(last.x - start.x, last.y - start.y) < 1.2)
        return;
      if (!moving) {
        moving = true;
        setDrag({ id, near: null });
      }
      Object.assign(el.style, placeStyle({ x: last.x, y: last.y, scale }));
      const n = snapTo(last.x, last.y);
      if (n !== near) {
        near = n;
        setDrag({ id, near: n });
      }
    };
    const up = () => {
      removeEventListener("pointermove", move);
      removeEventListener("pointerup", up);
      setDrag(null);
      if (!moving) return;
      if (near) post({ t: "slot", id, slot: near, size, scene: sceneId });
      else post({ t: "pos", id, x: last.x, y: last.y, size, scene: sceneId });
    };
    addEventListener("pointermove", move);
    addEventListener("pointerup", up);
  };

  const Scene = cur ? LAZY.get(cur.def.id) : null;
  const title = cur
    ? {
        kick: cur.def.kick,
        title: cur.def.title,
        sub: cur.def.sub,
        ...titles[cur.def.id],
      }
    : null;
  const cls = [
    s.root,
    mode === "full" ? s.full : s.embed,
    params.obs ? s.obs : "",
    idle ? s.idle : "",
  ].join(" ");

  const tv = (
    <div
      ref={root}
      className={cls}
      data-tier={tier}
      data-framing={viewMode ? "" : undefined}
      data-fit={params.fit ? "" : undefined}
      data-clean={params.clean ? "" : undefined}
      style={{
        ...tvVars(colors),
        ...(params.fit ? { ["--fit" as string]: params.fit } : {}),
      }}
    >
      <div className={s.frame} data-rows={settings.ticker.rows ?? "two"}>
        <div className={s.picture} ref={pictureEl} data-pic>
          {!params.obs && (visible || map) && (
            <div className={s.mapPane} data-rect={rect}>
              <WeatherMap
                center={[-96.5, 38.3]}
                zoom={3.4}
                label="Weather Center TV map"
                className={s.map}
                style={base ?? "vip-gold"}
                actions={false}
                page="tv"
                prefer={mode === "embed" ? "maplibre" : asks?.gl}
                flat={asks?.flat}
                onReady={onReady}
              />
              {!cur?.def.open && <div className={s.vignette} />}
            </div>
          )}
          {!params.obs && !params.clean && <div className={s.scanlines} />}
          {ctx && Scene && (
            <SceneContext.Provider value={ctx}>
              <div ref={sceneEl} className={s.scene} key={cur!.def.id + pos}>
                <Suspense fallback={null}>{createElement(Scene)}</Suspense>
              </div>
            </SceneContext.Provider>
          )}
          {title && !cur?.def.own && (
            <header
              ref={titleEl}
              data-tv-title=""
              className={s.title}
              key={`t${cur!.def.id}${pos}${title.title}`}
            >
              <div className={s.kick}>
                <i aria-hidden />
                {title.kick}
              </div>
              <h2 className={s.headline}>
                {headWords(title.title).map(([w, accent], j) => (
                  <span
                    key={j}
                    style={{
                      animationDelay: `${120 + j * 80}ms`,
                      marginRight: "0.22em",
                      ...(accent ? { color: "var(--gold)" } : null),
                    }}
                  >
                    {w}
                  </span>
                ))}
              </h2>
              {title.sub && <p className={s.sub}>{title.sub}</p>}
            </header>
          )}
        </div>
        <div
          ref={layer}
          className={s.widgets}
          data-edit={params.edit && !viewMode ? "" : undefined}
        >
          {placed.map(({ def, spot }) => {
            const at =
              spot.slot && moved[def.id]
                ? { ...spot, slot: moved[def.id] }
                : spot;
            const W = def.C;
            return (
              <div
                key={def.id}
                ref={(el) => {
                  if (el) wEls.current.set(def.id, el);
                  else wEls.current.delete(def.id);
                }}
                data-tv-widget=""
                className={s.widget}
                style={placeStyle(at)}
                data-ready={laid === layoutKey ? "" : undefined}
                data-picked={params.edit && picked === def.id ? "" : undefined}
                data-dragging={drag?.id === def.id ? "" : undefined}
                onPointerDown={
                  params.edit ? grab(def.id, spotXY(spot).scale) : undefined
                }
              >
                <Suspense fallback={null}>
                  <W />
                </Suspense>
              </div>
            );
          })}
          {params.edit && !viewMode && (picked || drag) && (
            <div className={s.slots} aria-hidden={!picked}>
              {SLOTS.map((sl) => (
                <button
                  key={sl.id}
                  type="button"
                  className={s.slotDot}
                  // Anchored like a widget on that spot, so edge spots stay inside the frame.
                  style={{
                    left: `${sl.x}%`,
                    top: `${sl.y}%`,
                    transform: `translate(-${sl.x}%, -${sl.y}%)`,
                  }}
                  data-free={free[sl.id] ? "" : undefined}
                  data-near={drag?.near === sl.id ? "" : undefined}
                  title={sl.label}
                  aria-label={`Put it at ${sl.label}`}
                  onClick={() =>
                    picked &&
                    post({
                      t: "slot",
                      id: picked,
                      slot: sl.id,
                      size,
                      scene: sceneId,
                    })
                  }
                />
              ))}
            </div>
          )}
        </div>
        {!params.clean && (
          <Tickers alerts={visible ? alerts : []} settings={settings} />
        )}
        <Stinger ref={stinger} />
        {mode === "full" && !params.kiosk && (
          <ShareButton scene={cur?.def.id} className={s.shareBtn} />
        )}
        {params.embed && (
          <a
            href="https://weather.sswx.space/tv"
            target="_blank"
            rel="noopener"
            className={s.embedLink}
          >
            SSWX Weather Center TV ↗
          </a>
        )}
        {mode === "full" && !params.kiosk && (
          <button
            type="button"
            className={s.fullBtn}
            onClick={() =>
              document.fullscreenElement
                ? void document.exitFullscreen().catch(() => {})
                : void root.current?.requestFullscreen?.().catch(() => {})
            }
          >
            Full screen
          </button>
        )}
        {mode === "embed" && (
          <Link href="/tv" className={s.embedLink} prefetch={false}>
            Watch full screen
          </Link>
        )}
      </div>
    </div>
  );
  // A fitted TV sits centered on a dark stage, the same shape on every screen it plays on.
  return params.fit ? <div className={s.stage}>{tv}</div> : tv;
}
