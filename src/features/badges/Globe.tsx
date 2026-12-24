"use client";

import { useEffect, useState } from "react";
import { pick, type Colors } from "@/lib/colors/pick";
import { RARITY } from "@/lib/badges";
import {
  nearPicture,
  ownKey,
  scenePicture,
  sceneFor,
  stockPicture,
  tierOf,
  type GlobeBadge,
} from "./globe/pick";
import type { Sealed } from "./globe/sealed";
import type { GlobeOrder } from "./globe/maker";
import s from "./badges.module.css";

export type { GlobeBadge } from "./globe/pick";
export type { Sealed } from "./globe/sealed";

/** The tier's color: the owner's own, from Map & data colors. */
export const tierColor = (rarity: string, colors?: Colors) =>
  pick(colors, `badge:${rarity}`, RARITY[rarity] ?? RARITY.common);

const hexRgb = (h: string): [number, number, number] => {
  const x = h.replace("#", "");
  return [0, 2, 4].map((k) => (parseInt(x.slice(k, k + 2), 16) || 0) / 255) as [
    number,
    number,
    number,
  ];
};

/** What the painter needs for one badge, and whether its shipped picture won't do. */
export function orderFor(
  b: GlobeBadge,
  sealed?: Sealed | null,
  colors?: Colors,
): { order: GlobeOrder; own: boolean } {
  const tier = tierOf(b.rarity);
  const color = tierColor(b.rarity, colors);
  // The stones and the glass wear the tier's color. The pictures that came with the app are in
  // the usual ones; another color is painted here.
  const usual =
    color.toLowerCase() === (RARITY[b.rarity] ?? RARITY.common).toLowerCase();
  const gem = hexRgb(color).map((x) => x * x) as [number, number, number];
  const scene = sceneFor(b);
  return {
    order: {
      scene,
      tier,
      seed: sealed ? `${scene}|${sealed.at}` : `sswx${scene}`,
      sealed: sealed ?? null,
      gem,
      name: b.name.trim() || "Badge name",
      tierName: b.rarity,
    },
    own:
      !!sealed ||
      !((usual && stockPicture(b)) || ownKey(b, color) === b.auto_key),
  };
}

/** The address of a badge's picture: the one that came with the app, then the member's own. */
export function useGlobe(
  b: GlobeBadge,
  o: {
    sealed?: Sealed | null;
    colors?: Colors;
    /** Under about 130 CSS pixels. */
    small?: boolean;
    still?: boolean;
    /** Still being typed or picked: waits for a pause, and isn't kept. */
    draft?: boolean;
  },
) {
  const { order, own } = orderFor(b, o.sealed, o.colors);
  const want = own && !o.still ? JSON.stringify(order) : null;
  const { draft } = o;
  const [mine, setMine] = useState<{ of: string; url: string } | null>(null);
  useEffect(() => {
    if (!want) return;
    let live = true;
    // The painter is only loaded for a badge that needs it.
    const t = setTimeout(
      () => {
        import("./globe/maker")
          .then((m) =>
            m.globePicture(JSON.parse(want) as GlobeOrder, { draft }),
          )
          .then((url) => live && setMine({ of: want, url }))
          .catch(() => {
            /* this device keeps the picture that came with the app */
          });
      },
      draft ? 650 : 60,
    );
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [want, draft]);
  return {
    base: stockPicture(b, o.small) ?? nearPicture(b, o.small),
    mine: want && mine?.of === want ? mine.url : null,
    order,
  };
}

/**
 * A badge as a globe: a real little storm on its tier's stand. `sealed` puts it under the real
 * sky it was earned in; until that is painted, the badge's usual picture stands there.
 */
export function Globe({
  badge,
  sealed,
  colors,
  size,
  dim,
  still,
  draft,
  small,
  className,
}: {
  badge: GlobeBadge;
  sealed?: Sealed | null;
  colors?: Colors;
  /** CSS pixels; leave out to fill the space it is given. */
  size?: number;
  /** Not earned yet: a gray shape behind frosted glass. */
  dim?: boolean;
  /** Only the picture that came with the app. */
  still?: boolean;
  draft?: boolean;
  /** The size of a shelf, for globes that fill their space. */
  small?: boolean;
  className?: string;
}) {
  const g = useGlobe(badge, {
    sealed,
    colors,
    small: small ?? (size !== undefined && size <= 150),
    still: still || dim,
    draft,
  });
  return (
    <span
      className={`${s.globe} ${className ?? ""}`}
      data-dim={dim || undefined}
      style={size ? { width: size, height: size } : undefined}
    >
      {/* Static pictures with their own long cache: no image service, no cost. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={g.base}
        alt=""
        width={size ?? 280}
        height={size ?? 280}
        loading="lazy"
        decoding="async"
        data-off={g.mine ? true : undefined}
        onError={(e) => {
          const plain = scenePicture(badge, true);
          if (!e.currentTarget.src.endsWith(plain)) e.currentTarget.src = plain;
        }}
      />
      {g.mine && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={g.mine} alt="" decoding="async" data-mine />
      )}
    </span>
  );
}
