/**
 * High-quality shares (Fix list #43 spec §17): the maps that can be made print-grade on GitHub
 * Actions (`scripts/share/hq.py`), and in which kinds. Client-safe.
 */
export type HqKind = "png" | "gif" | "mp4";
export const HQ_PRODUCTS = {
  radar: { label: "Radar", kinds: ["png", "gif", "mp4"] },
  qpe24: { label: "Last 24 hours of rain", kinds: ["png"] },
  rain7: { label: "Last 7 days of rain", kinds: ["png"] },
  snow7: { label: "Last 7 days of snow", kinds: ["png"] },
  spc1: { label: "SPC Day 1 outlook", kinds: ["png"] },
  spc2: { label: "SPC Day 2 outlook", kinds: ["png"] },
  spc3: { label: "SPC Day 3 outlook", kinds: ["png"] },
} as const satisfies Record<
  string,
  { label: string; kinds: readonly HqKind[] }
>;
export type HqProduct = keyof typeof HQ_PRODUCTS;

export const HQ_KINDS: Record<
  HqKind,
  { name: string; size: string; wait: string }
> = {
  png: { name: "Picture", size: "2160 × 2700 PNG", wait: "1 to 2 minutes" },
  gif: { name: "GIF", size: "1440 × 1800, 24 frames", wait: "3 to 4 minutes" },
  mp4: { name: "Video", size: "2160 × 2700 MP4", wait: "3 to 4 minutes" },
};
/** How many one person can make a day (the free Actions minutes and storage). */
export const HQ_PER_DAY = 10;

export const isHqProduct = (p: unknown): p is HqProduct =>
  typeof p === "string" && Object.hasOwn(HQ_PRODUCTS, p);
