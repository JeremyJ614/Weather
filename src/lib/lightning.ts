/**
 * The Lightning Storm as a backdrop (owner's note on the pick: it lives in the Extras page's Randoms
 * tabs, and admin → Extras can also put it behind the top banner of any page). Kept with the Extras
 * switches (the `_lightning` key of the `extras_items` setting), which is public to read and
 * editable by Extras admins. Starts empty: no page shows it until the owner picks one.
 */
export type LightningBackdrop = {
  /** Page slugs whose top banner shows it. */
  pages: string[];
  hue: number;
  intensity: number;
  speed: number;
};

export const DEFAULT_LIGHTNING: LightningBackdrop = {
  pages: [],
  hue: 215,
  intensity: 0.8,
  speed: 1,
};

const num = (v: unknown, lo: number, hi: number, d: number) =>
  typeof v === "number" && Number.isFinite(v)
    ? Math.min(hi, Math.max(lo, v))
    : d;

/** Valid values only; anything else is the default. */
export function cleanLightning(raw: unknown): LightningBackdrop {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<
    string,
    unknown
  >;
  return {
    pages: Array.isArray(r.pages)
      ? [
          ...new Set(
            r.pages.filter(
              (x): x is string =>
                typeof x === "string" && /^[a-z0-9-]{1,60}$/.test(x),
            ),
          ),
        ].slice(0, 100)
      : [],
    hue: num(r.hue, 0, 360, DEFAULT_LIGHTNING.hue),
    intensity: num(r.intensity, 0.2, 2, DEFAULT_LIGHTNING.intensity),
    speed: num(r.speed, 0.2, 3, DEFAULT_LIGHTNING.speed),
  };
}
