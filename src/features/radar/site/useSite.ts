"use client";

import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import type { Colors } from "@/lib/colors/pick";
import { foldedColor, inkRow, siteStops, type SiteMap } from "@/lib/radar/site";
import type { Site } from "@/features/replay/radar/level2/sites";
import { OVER_RADAR } from "../useNoaa";
import type { SiteFeed, SiteState, Turn } from "./feed";
import type { SweepLayer } from "./SweepLayer";
import type { Dots } from "./dots";

type Place = { lat: number; lon: number; label: string } | null;
type Mp = {
  getLayer: (id: string) => unknown;
  addLayer: (l: unknown, before?: string) => void;
  removeLayer: (id: string) => void;
  getCenter: () => { lat: number; lng: number };
  flyTo: (o: object) => void;
};
type Kit = {
  feed: SiteFeed;
  layer: SweepLayer;
  dots: Dots;
  mp: Mp;
};
const NONE: Turn[] = [];

/** How often the beam moves while it swings: smoothly on strong phones, not at all on weak ones. */
export const stepOf = () => {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return 0;
  const tier = document.documentElement.dataset.tier;
  return tier === "low" ? 0 : tier === "high" ? 16 : 33;
};
export const accent = () => {
  const c = getComputedStyle(document.documentElement)
    .getPropertyValue("--accent")
    .trim();
  return /^#[0-9a-f]{6}$/i.test(c) ? c : "#ffd27a";
};

/**
 * One radar on the page's map (upgrade 7.2): opens the radar nearest the viewer's place that is
 * on the air (or the one with the strongest storm, with no place saved), follows it while it's
 * looked at, and stops when it isn't.
 */
export function useSite({
  map,
  ready,
  provider,
  m,
  colors,
  place,
  smooth,
  hour,
}: {
  map: RefObject<unknown>;
  ready: boolean;
  provider: string;
  /** The map to draw, or none. */
  m: SiteMap | null;
  colors?: Colors;
  place: Place;
  smooth: boolean;
  /** Load the last 40 minutes as well. */
  hour: boolean;
}) {
  const on = !!m;
  const [state, setState] = useState<SiteState | null>(null);
  const [kit, setKit] = useState<Kit | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [tilt, setTilt] = useState(0.5);
  const [motion, setMotion] = useState<[number, number]>([0, 0]);
  const wear = useMemo(() => {
    if (!m) return null;
    return {
      m,
      ink: inkRow(m, siteStops(m, colors)),
      folded: foldedColor(colors),
      smooth,
      solid: 1,
      motion,
    };
  }, [m, colors, smooth, motion]);
  const now = useRef({ wear, m, tilt, place });
  useEffect(() => {
    now.current = { wear, m, tilt, place };
  });

  // The painter, the feed and the radars' markers come with the first look at one of these maps.
  useEffect(() => {
    const mp = map.current as Mp | null;
    if (!on || !ready || !mp) return;
    let live = true;
    let made: Kit | null = null;
    Promise.all([
      import("./feed"),
      import("./SweepLayer"),
      import("./dots"),
    ]).then(([f, l, d]) => {
      const w = now.current.wear;
      if (!live || !w) return;
      const layer = new l.SweepLayer({ ...w, light: accent() }, stepOf());
      const feed = new f.SiteFeed((s) => {
        if (!live) return;
        if (s.site) layer.setRadar(s.site);
        layer.feed(s.frames.at(-1) ?? null, s.part);
        setState(s);
      });
      const dots = d.addDots(mp, provider, (id) => setPicked(id));
      mp.addLayer(
        layer,
        [...OVER_RADAR, d.DOTS].find((x) => mp.getLayer(x)),
      );
      made = { feed, layer, dots, mp };
      setKit(made);
    });
    return () => {
      live = false;
      setKit(null);
      setState(null);
      if (!made) return;
      made.feed.close();
      made.dots.remove();
      try {
        if (mp.getLayer(made.layer.id)) mp.removeLayer(made.layer.id);
      } catch {
        /* the map is already gone */
      }
    };
  }, [map, on, ready, provider]);

  // Which radar: the one tapped, or the nearest to the place that is on the air.
  const spot = place ? `${place.lat},${place.lon}` : "";
  useEffect(() => {
    if (!kit) return;
    let live = true;
    (async () => {
      const { nearestSites, siteById } =
        await import("@/features/replay/radar/level2/sites");
      const { place: p, m: look, tilt: t } = now.current;
      let near: Site[] = [];
      const own = picked ? siteById(picked) : null;
      if (own) near = nearestSites(own.lat, own.lon, 4);
      else if (p) near = nearestSites(p.lat, p.lon, 5);
      else {
        const { busiest } = await import("./storms");
        const s = await busiest().catch(() => null);
        const c = kit.mp.getCenter();
        near = nearestSites(s?.lat ?? c.lat, s?.lon ?? c.lng, 5);
      }
      if (!live || !near[0] || !look) return;
      void kit.feed.open(near, { tilt: t, want: look.want });
    })();
    return () => {
      live = false;
    };
  }, [kit, picked, spot]);

  // The camera goes to the radar once it is known to be on the air.
  const site = state?.site ?? null;
  const up = state?.phase === "live";
  const siteId = up ? site?.id : "";
  useEffect(() => {
    if (!kit || !site || !siteId) return;
    kit.dots.mark(siteId, state?.silent.map((x) => x.site.id) ?? []);
    const p = now.current.place;
    const near =
      p && !picked && Math.hypot(p.lat - site.lat, p.lon - site.lon) < 1.9;
    kit.mp.flyTo({
      center: near ? [p.lon, p.lat] : [site.lon, site.lat],
      zoom: near ? 7.3 : 6.7,
      duration: 1500,
    });
    // The radar's own name stands for it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kit, siteId]);

  // Its tilt, measurement and colors.
  const want = m?.want;
  useEffect(() => {
    if (kit && want) void kit.feed.setLook({ tilt, want });
  }, [kit, tilt, want]);
  useEffect(() => {
    if (kit && wear) kit.layer.setWear({ ...wear, light: accent() });
  }, [kit, wear]);

  // The storms' own motion, for the map that takes it out.
  const relative = !!m?.relative;
  useEffect(() => {
    if (!relative || !site || !siteId) return;
    let live = true;
    import("./storms")
      .then((s) => s.motionNear(site))
      .then((v) => live && v && setMotion(v))
      .catch(() => {});
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [relative, siteId]);

  // The last 40 minutes, once Play asks for them.
  useEffect(() => {
    if (kit && hour && siteId) void kit.feed.loop();
  }, [kit, hour, siteId, tilt, want]);

  // Nothing is asked for while the map is out of sight.
  useEffect(() => {
    if (!kit) return;
    const box = (
      map.current as { getContainer?: () => HTMLElement } | null
    )?.getContainer?.();
    let seen = true;
    const tell = () => kit.feed.sleep(!seen || document.hidden);
    const eye = new IntersectionObserver(
      ([e]) => {
        seen = e.isIntersecting;
        tell();
      },
      { rootMargin: "240px" },
    );
    if (box) eye.observe(box);
    document.addEventListener("visibilitychange", tell);
    return () => {
      eye.disconnect();
      document.removeEventListener("visibilitychange", tell);
    };
  }, [kit, map]);

  return {
    state,
    frames: state?.frames ?? NONE,
    motion,
    tilt: state?.tilt ?? tilt,
    setTilt,
    pick: setPicked,
    /** One frame of the loop; the newest one is the live picture. */
    show: (t: Turn | null) => kit?.layer.hold(t),
    layer: kit?.layer ?? null,
  };
}
export type SiteView = ReturnType<typeof useSite>;
