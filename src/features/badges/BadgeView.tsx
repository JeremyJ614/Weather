"use client";

import { BadgeEmblem, BadgePlate } from "@/components/BadgeIcon";
import { useDesign } from "@/features/designs/Designs";
import type { Colors } from "@/lib/colors/pick";
import { Globe, tierColor, type GlobeBadge, type Sealed } from "./Globe";
import s from "./badges.module.css";

/**
 * One badge in a line of text or a list, in the look the owner chose (Admin → Designs):
 * its globe with name and tier beside it, or the award plate from before.
 */
export function BadgeView({
  badge,
  colors,
  sealed,
  size = 64,
  draft,
}: {
  badge: GlobeBadge & { description?: string };
  colors?: Colors;
  sealed?: Sealed | null;
  size?: number;
  /** Its name or tier is being changed right now. */
  draft?: boolean;
}) {
  const look = useDesign("badges");
  if (look !== "globes") return <BadgePlate badge={badge} colors={colors} />;
  return (
    <span
      className={s.view}
      style={
        { "--tier": tierColor(badge.rarity, colors) } as React.CSSProperties
      }
      title={badge.description || undefined}
    >
      <Globe
        badge={badge}
        colors={colors}
        sealed={sealed}
        size={size}
        draft={draft}
      />
      <span>
        <b>{badge.name || "Badge name"}</b>
        <small>{badge.rarity}</small>
      </span>
    </span>
  );
}

/** A small badge for progress rows: faded until it is earned. */
export function BadgeMark({
  badge,
  colors,
  size = 40,
  dim,
}: {
  badge: GlobeBadge;
  colors?: Colors;
  size?: number;
  dim?: boolean;
}) {
  const look = useDesign("badges");
  return look === "globes" ? (
    <Globe
      badge={badge}
      colors={colors}
      size={Math.round(size * 1.3)}
      dim={dim}
      still
    />
  ) : (
    <BadgeEmblem badge={badge} colors={colors} size={size} dim={dim} />
  );
}
