"use client";

import {
  Suspense,
  createElement,
  lazy,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type LazyExoticComponent,
} from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import type { MapCtl, ReadyMap } from "@/features/map/WeatherMap";
import type { MapProvider } from "@/features/map/provider";
import {
  DEFAULT_TRANSITION,
  type TransitionId,
  type TvSettings,
  type WidgetPos,
} from "@/lib/tv/settings";
import {
  SceneContext,
  useFeed,
  type SceneCtx,
  type SceneDef,
  type SceneTitle,
  type Tier,
  type TvMap,
} from "./core";
import { SCENES, SCENE_BY_ID, sceneOpt } from "./scenes";
import { WIDGETS } from "./widgets";
import { Tickers, type TvAlert } from "./Ticker";
import { Stinger, type StingerApi } from "./stinger/Stinger";
import { ShareButton } from "./Share";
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

const placeStyle = (p: WidgetPos) => ({
  left: `${p.x}%`,
  top: `${p.y}%`,
  transform: `translate(-${p.x}%, -${p.y}%) scale(${p.scale})`,
  transformOrigin: `${p.x}% ${p.y}%`,
});

type Props = {
  settings: TvSettings;
  /** "full": the /tv page; "embed": the homepage card. */
  mode?: "full" | "embed";
};

/**
 * Weather Center TV: one shared 3D map for every map screen (layers swap under a transition,
 * the camera drifts), screens that load only when they play, two tickers and pinned widgets.
 */
export function Tv({ settings, mode = "full" }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const stinger = useRef<StingerApi>(null);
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
  }>({
    obs: false,
    kiosk: false,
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
  const [doneBox] = useState(() => ({ fn: () => {} }));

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
    queueMicrotask(() => {
      setTier(t);
      setCalm(matchMedia("(prefers-reduced-motion: reduce)").matches);
      setParams({
        only: only.length ? only : undefined,
        obs: mode === "full" && q.get("mode") === "obs",
        // ?embed=1 is the embed code's address: no controls, a small link back to the TV.
        kiosk:
          mode === "full" && (q.get("kiosk") === "1" || q.get("embed") === "1"),
        embed: mode === "full" && q.get("embed") === "1",
        t: tr && /^[a-z]+$/.test(tr) ? (tr as TransitionId) : undefined,
        // Admin previews: a short time per screen, and no widgets (the editor draws its own).
        secs:
          mode === "full" && Number(q.get("secs")) >= 3
            ? Math.min(600, Number(q.get("secs")))
            : undefined,
        noWidgets: mode === "full" && q.get("widgets") === "0",
        force:
          mode === "full" && q.get("w")
            ? q.get("w")!.split(",").filter(Boolean)
            : undefined,
      });
    });
  }, [mode]);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) =>
      setPortrait(e.contentRect.width < e.contentRect.height),
    );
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

  // Build the playlist (shuffled per cycle when the owner asks for it).
  useEffect(() => {
    const base = playlist(settings, tier, params.only).map((x) =>
      params.secs ? { ...x, secs: params.secs } : x,
    );
    queueMicrotask(() => {
      setList(settings.shuffle && !params.only ? shuffled(base) : base);
      setPos(0);
    });
  }, [settings, tier, params.only, params.secs]);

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

  // Preload the next screen's code while this one plays.
  useEffect(() => {
    if (nextItem) void nextItem.def.load();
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
        const n = step.current++;
        const nxt = list[(pos + 1) % list.length];
        await stinger.current?.play(
          transitionFor(n),
          titles[nxt.def.id]?.title ?? nxt.def.title,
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
  const rect = params.obs ? "none" : (cur?.def.map ?? "full");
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
    if (document.documentElement.dataset.tier === "high") ctl.terrain(true);
    // Keep the map credit small (the "i" stays on screen, as the tile licenses ask).
    root.current
      ?.querySelector(".maplibregl-compact-show")
      ?.classList.remove("maplibregl-compact-show");
    setMap({ m: m as unknown as TvMap, ctl, provider });
  };

  const ctx: SceneCtx | null = useMemo(() => {
    if (!cur) return null;
    const id = cur.def.id;
    return {
      id,
      map: map?.m ?? null,
      ctl: map?.ctl ?? null,
      provider: map?.provider ?? null,
      ready: !!map && cur.def.map !== "none",
      secs: cur.secs,
      opt: cur.opt,
      portrait,
      tier,
      calm,
      settings,
      done: () => doneBox.fn(),
      title: (t) =>
        setTitles((all) => ({ ...all, [id]: { ...all[id], ...t } })),
    };
  }, [cur, map, portrait, tier, calm, settings, doneBox]);

  const widgets = useMemo(() => {
    const saved = new Map(settings.widgets.map((w) => [w.id, w]));
    return WIDGETS.filter(
      (w) =>
        params.force?.includes(w.id) ||
        ((saved.get(w.id)?.on ?? w.on) && !(w.heavy && tier === "low")),
    ).map((w) => {
      const sv = saved.get(w.id);
      return { def: w, pos: sv?.pos ?? w.pos, per: sv?.per ?? {} };
    });
  }, [settings.widgets, tier, params.force]);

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

  return (
    <div ref={root} className={cls} data-tier={tier}>
      <div className={s.frame}>
        <div className={s.picture}>
          {!params.obs && (visible || map) && (
            <div className={s.mapPane} data-rect={rect}>
              <WeatherMap
                center={[-96.5, 38.3]}
                zoom={3.4}
                label="Weather Center TV map"
                className={s.map}
                style="vip-gold"
                picker={false}
                actions={false}
                page="tv"
                prefer={mode === "embed" ? "maplibre" : undefined}
                onReady={onReady}
              />
              <div className={s.vignette} />
            </div>
          )}
          {!params.obs && <div className={s.scanlines} />}
          {ctx && Scene && (
            <SceneContext.Provider value={ctx}>
              <div className={s.scene} key={cur!.def.id + pos}>
                <Suspense fallback={null}>{createElement(Scene)}</Suspense>
              </div>
            </SceneContext.Provider>
          )}
          {title && (
            <header
              className={s.title}
              key={`t${cur!.def.id}${pos}${title.title}`}
            >
              <div className={s.kick}>
                <i aria-hidden />
                {title.kick}
              </div>
              <h2 className={s.headline}>
                {title.title.split(" ").map((w, j) => (
                  <span
                    key={j}
                    style={{
                      animationDelay: `${120 + j * 80}ms`,
                      marginRight: "0.22em",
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
        <div className={s.widgets}>
          {!params.noWidgets &&
            widgets.map(({ def, pos: p, per }) => {
              const here = (cur && per[cur.def.id]) || p;
              if (here.hidden) return null;
              const W = def.C;
              return (
                <div key={def.id} className={s.widget} style={placeStyle(here)}>
                  <Suspense fallback={null}>
                    <W />
                  </Suspense>
                </div>
              );
            })}
        </div>
        <Tickers alerts={visible ? alerts : []} settings={settings} />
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
}
