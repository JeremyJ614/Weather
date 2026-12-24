import type { Badge } from "@/lib/badges";
import type { Sealed } from "../globe/sealed";

/** A row of `badge_news()`: a badge this member has and hasn't been shown yet. */
export type NewsRow = Pick<
  Badge,
  "id" | "name" | "description" | "icon" | "rarity"
> & {
  auto_key: string | null;
  scene: string | null;
  awarded_at: string;
  storm: unknown;
  /** How many members have it, and how many members there are. */
  held: number;
  members: number;
};
/** One that is ready to be shown: its weather known, its globe painted. */
export type Ready = NewsRow & { sealed: Sealed | null; pic: string | null };

/** Epic and legendary badges get the whole screen, the rest a card in the corner. */
export const isBig = (b: { rarity: string }) =>
  b.rarity === "epic" || b.rarity === "legendary";

/** How rare it really is, or nothing when most members have it. */
export function shareWords(b: Pick<NewsRow, "held" | "members">) {
  if (b.held <= 1) return "You're the first to earn it";
  const pct = (b.held / Math.max(1, b.members)) * 100;
  return pct <= 50
    ? `Held by ${pct < 1 ? "under 1" : Math.round(pct)}% of members`
    : null;
}
