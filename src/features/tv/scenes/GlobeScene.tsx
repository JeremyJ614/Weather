"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { PULSE } from "@/lib/map/globes";
import { mountGlobe, type GlobeApi } from "@/features/globe/mount";
import { tvc } from "@/lib/tv/colors";
import { useColors, useFeed, useScene } from "../core";
import { LegendCard } from "./kit";
import s from "./Scenes.module.css";

type Haz = { k: string; n: string; mag?: number };
const LEVEL: Record<string, [string, number[]]> = {
  jet: ["250 mb jet stream", [20, 40, 60, 80]],
  mid: ["500 mb winds", [10, 20, 30, 45]],
  low: ["850 mb winds", [5, 12, 20, 30]],
  sfc: ["Surface winds", [3, 7, 11, 16]],
};
const mph = (ms: number) => Math.round(ms * 2.237);

/** The Planet Pulse or Jet Stream globe: backed off to show the whole Earth and space, turning slowly from the US. */
/** Camera distance that shows the whole globe (radius 1, 32° vertical view) with a margin. */
function wholeGlobeDist(el: HTMLElement) {
  const aspect = el.clientWidth / Math.max(1, el.clientHeight);
  const half = Math.min(
    16,
    (Math.atan(Math.tan((16 * Math.PI) / 180) * aspect) * 180) / Math.PI,
  );
  return 1 / Math.sin((half * 0.82 * Math.PI) / 180);
}

export default function GlobeScene() {
  const ctx = useScene();
  const colors = useColors();
  const SPEED = [1, 2, 3, 4, 5].map((n) => tvc(colors, `tv:wind:${n}`));
  const box = useRef<HTMLDivElement>(null);
  const kind = ctx.opt.globe === "jet" ? "jet" : "pulse";
  const level = String(ctx.opt.level ?? "jet");
  const [noWinds, setNoWinds] = useState(false);
  const { data } = useFeed<{ hazards: Haz[] }>(
    kind === "pulse" ? "/api/globe/hazards" : null,
    600_000,
  );
  const counts = useMemo(() => {
    const c = new Map<string, number>();
    for (const h of data?.hazards ?? []) c.set(h.k, (c.get(h.k) ?? 0) + 1);
    return c;
  }, [data]);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    let api: GlobeApi | null = null;
    let gone = false;
    mountGlobe(el, {
      globe: kind,
      look:
        kind === "jet"
          ? "map"
          : String(ctx.opt.look ?? "merge") === "dots"
            ? "dots"
            : "merge",
      level: level as "jet",
      lat: 30,
      lon: -96,
      dist: ctx.opt.clean ? wholeGlobeDist(el) : ctx.portrait ? 5.4 : 4.6,
      stars: true,
      spin: 0.55,
      windRamp: SPEED,
      pixelRatio: Math.min(
        devicePixelRatio || 1,
        ctx.tier === "high" ? 2 : ctx.tier === "mid" ? 1.5 : 1,
      ),
    })
      .then((a) => {
        if (gone) return a.dispose();
        api = a;
        setNoWinds(a.noWinds);
        ctx.done();
      })
      .catch(() => ctx.done());
    return () => {
      gone = true;
      api?.dispose();
    };
    // Mounted once per screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <>
      <div ref={box} className={s.globe} />
      {kind === "pulse" ? (
        <LegendCard
          title="Planet Pulse · live hazards"
          items={PULSE.filter((p) => counts.has(p.k)).map((p) => ({
            label: `${p.label} · ${counts.get(p.k)}`,
            color: p.def,
          }))}
          foot="USGS, NASA EONET and GDACS"
        />
      ) : (
        <LegendCard
          title={LEVEL[level]?.[0] ?? "Winds"}
          items={(LEVEL[level]?.[1] ?? [])
            .map((v, i, a) => ({
              label:
                i === 0
                  ? `Under ${mph(v)} mph`
                  : `${mph(a[i - 1])} to ${mph(v)} mph`,
              color: SPEED[i],
            }))
            .concat([
              {
                label: `Over ${mph((LEVEL[level]?.[1] ?? [80]).at(-1)!)} mph`,
                color: SPEED[4],
              },
            ])}
          foot={
            noWinds
              ? "Winds appear after the next GFS build"
              : "GFS model winds, updated every 6 hours"
          }
        />
      )}
    </>
  );
}
