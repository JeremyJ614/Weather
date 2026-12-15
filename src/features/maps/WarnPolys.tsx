"use client";

import { useId } from "react";
import { pick } from "@/lib/colors/pick";
import { useOwnColors } from "@/lib/colors/useOwnColors";
import { KINDS, effectOn, type PageId } from "@/lib/warnfx";
import { Polys, type Layer } from "./useLayer";
import { setPageFx, useSiteFx, useViewerFx } from "./warnfxStore";
import s from "./WarnFx.module.css";

/**
 * A warning map's polygons, with the three warning kinds that matter most (tornado, severe
 * thunderstorm, flash flood) given a soft inner glow and a shimmering dashed edge. The colors,
 * pace and strength are the owner's (Admin, Map & data colors); the effect pauses for reduced
 * motion and a visitor can switch it off for every page or just this one.
 */
export function WarnPolys({
  polys,
  page,
}: {
  polys: Layer["polys"];
  page: PageId;
}) {
  const site = useSiteFx();
  const viewer = useViewerFx();
  const colors = useOwnColors();
  const on = effectOn(site, viewer, page);
  return (
    <>
      <Polys polys={polys} />
      {on && (
        <FxLayers
          polys={polys}
          colors={colors}
          speed={site.speed}
          strength={site.strength}
        />
      )}
    </>
  );
}

/** The glow, blurred inner stroke and dashed edges of every polygon that has a kind (also the admin preview). */
export function FxLayers({
  polys,
  colors,
  speed,
  strength,
}: {
  polys: Layer["polys"];
  colors: Record<string, string> | undefined;
  speed: number;
  strength: number;
}) {
  const uid = useId().replace(/:/g, "");
  const vars = {
    "--wfx-dur": `${speed}s`,
    "--wfx-amp": String(strength / 100),
  } as React.CSSProperties;
  return (
    <>
      {KINDS.map((k) => {
        const mine = polys.filter((p) => p.k === k.id);
        if (!mine.length) return null;
        const col = pick(colors, `warnfx:${k.id}`, k.def);
        const clip = `wfx-${uid}-${k.id}`;
        return (
          <g key={k.id} pointerEvents="none" aria-hidden>
            <defs>
              <clipPath id={clip}>
                {mine.map((p, i) => (
                  <path key={i} d={p.d} />
                ))}
              </clipPath>
              <filter
                id={`${clip}-b`}
                x="-5%"
                y="-5%"
                width="110%"
                height="110%"
              >
                <feGaussianBlur stdDeviation="3.5" />
              </filter>
            </defs>
            <g clipPath={`url(#${clip})`}>
              <g
                className={`${s.glow} ${s[k.id]}`}
                style={vars}
                filter={`url(#${clip}-b)`}
              >
                {mine.map((p, i) => (
                  <path
                    key={i}
                    d={p.d}
                    fill="none"
                    stroke={col}
                    strokeWidth={16}
                    strokeLinejoin="round"
                    vectorEffect="non-scaling-stroke"
                  />
                ))}
              </g>
            </g>
            {[s.edgeA, s.edgeB].map((cls, n) => (
              <g key={n} className={cls} style={vars}>
                {mine.map((p, i) => (
                  <path
                    key={i}
                    d={p.d}
                    fill="none"
                    stroke={col}
                    strokeWidth={1.8}
                    strokeDasharray="6 6"
                    strokeDashoffset={n ? 6 : 0}
                    strokeLinejoin="round"
                    vectorEffect="non-scaling-stroke"
                  />
                ))}
              </g>
            ))}
          </g>
        );
      })}
    </>
  );
}

/** One button under a warning map: the glow and shimmer on or off for this page, on this device. */
export function WarnFxChip({ page }: { page: PageId }) {
  const site = useSiteFx();
  const viewer = useViewerFx();
  // The owner has switched it off here: there is nothing for a visitor to switch.
  if (!site.on || site.offPages.includes(page)) return null;
  const off = viewer.off || viewer.offPages.includes(page);
  return (
    <button
      type="button"
      aria-pressed={!off}
      onClick={() => (off ? setPageFx(page, false) : setPageFx(page, true))}
      className="inline-flex min-h-11 items-center gap-2 justify-self-start rounded-full border border-line bg-surface px-4 text-sm text-text"
    >
      <i
        aria-hidden
        className={`size-2.5 rounded-full ${off ? "bg-muted" : "bg-accent"}`}
      />
      Warning glow: {off ? "off" : "on"}
    </button>
  );
}
