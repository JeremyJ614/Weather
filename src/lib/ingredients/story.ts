import type { Pastel } from "./calc";

/**
 * Plain words for the Atmospheric Parameters page (W6): what each ingredient is, how today's
 * value reads against its usual cuts, which ingredients are in place and which one is holding
 * storms back. Pure; the numbers are the page's own.
 */
export type Mix = {
  cape: number;
  srh: number;
  shear: number;
  li: number;
  dew: number;
  cin: number | null;
  pop: number;
};

export type Check = {
  key: "fuel" | "moisture" | "shear" | "spin" | "lid";
  label: string;
  state: "ready" | "close" | "missing";
  say: string;
};

const st = (v: number, close: number, ready: number): Check["state"] =>
  v >= ready ? "ready" : v >= close ? "close" : "missing";

/** The five things a severe storm needs, each in place, nearly there or missing. */
export function checks(m: Mix): Check[] {
  const fuel = st(m.cape, 500, 1000);
  const moisture = st(m.dew, 13, 16);
  const shear = st(m.shear, 25, 35);
  const spin = st(m.srh, 100, 150);
  const lid: Check["state"] =
    m.cin == null || m.cape < 100
      ? "missing"
      : m.cin < 50
        ? "ready"
        : m.cin < 125
          ? "close"
          : "missing";
  return [
    {
      key: "fuel",
      label: "Fuel",
      state: fuel,
      say:
        fuel === "ready"
          ? "Warm, buoyant air is ready to rise fast."
          : fuel === "close"
            ? "Some energy, enough for ordinary storms."
            : "The air has little energy to rise.",
    },
    {
      key: "moisture",
      label: "Moisture",
      state: moisture,
      say:
        moisture === "ready"
          ? "Humid enough to feed strong storms."
          : moisture === "close"
            ? "A little humid, but storms would want more."
            : "Too dry near the ground.",
    },
    {
      key: "shear",
      label: "Wind shear",
      state: shear,
      say:
        shear === "ready"
          ? "Winds change enough with height to organize storms."
          : shear === "close"
            ? "Storms could hold together for a while."
            : "Storms would fall apart quickly.",
    },
    {
      key: "spin",
      label: "Spin",
      state: spin,
      say:
        spin === "ready"
          ? "Low-level winds turn enough for storms to rotate."
          : spin === "close"
            ? "Some turning in the low-level wind."
            : "Little turning for a storm to use.",
    },
    {
      key: "lid",
      label: "Open lid",
      state: lid,
      say:
        m.cape < 100
          ? "No buoyant air for a lid to hold down."
          : m.cin == null
            ? "No reading for this hour."
            : lid === "ready"
              ? "Nothing is holding rising air down."
              : lid === "close"
                ? "A warm layer aloft is slowing storms; a front could break it."
                : "A strong warm layer aloft is capping storms.",
    },
  ];
}

/** One sentence on the hour: what's there, and what's missing. */
export function verdict(m: Mix, score: number): string {
  const c = checks(m);
  const there = c.filter((x) => x.state === "ready");
  const gone = c.filter((x) => x.state === "missing");
  const list = (a: Check[]) => {
    const w = a.map((x) =>
      x.key === "lid" ? "an open lid" : x.label.toLowerCase(),
    );
    return w.length < 2
      ? (w[0] ?? "")
      : `${w.slice(0, -1).join(", ")} and ${w.at(-1)}`;
  };
  if (!gone.length && there.length >= 4)
    return m.pop >= 30
      ? "Everything severe storms need is in place, and rain is in the forecast."
      : "The ingredients are in place, but little is expected to set storms off.";
  if (!there.length)
    return score >= 15
      ? "Nothing is fully in place, though a few ingredients are building."
      : "None of the ingredients are in place. A quiet hour.";
  if (!gone.length)
    return `${cap(list(there))} in place, and the rest is close.`;
  return `${cap(list(there))} in place. Missing: ${list(gone)}.`;
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export type Guide = {
  what: string;
  /** Where the labeled steps begin on the meter, low to high, and the meter's end. */
  cuts: number[];
  names: string[];
  max: number;
  min?: number;
};

export const GUIDE: Record<string, Guide> = {
  cape: {
    what: "The energy rising air can use, like fuel in a tank. More CAPE means faster updrafts, bigger hail and more lightning.",
    cuts: [500, 1000, 1500, 2500, 4000],
    names: ["Minimal", "Some", "Moderate", "High", "Very high", "Extreme"],
    max: 5000,
  },
  shear: {
    what: "How much the wind changes from the ground to about 18,000 feet. It tilts storms so rain doesn't choke the updraft, and lets them last for hours.",
    cuts: [20, 35, 45, 60],
    names: ["Low", "Some", "Moderate", "High", "Very high"],
    max: 80,
  },
  srh: {
    what: "How much the low-level wind can make a storm rotate. Above 150 is enough for supercells; above 300 is a real tornado concern when there's fuel too.",
    cuts: [75, 150, 300, 400],
    names: ["Low", "Some", "Moderate", "High", "Extreme"],
    max: 500,
  },
  li: {
    what: "How warm a rising bubble of air would be next to the air around it, 18,000 feet up. Below zero it keeps rising on its own; the lower, the more unstable.",
    cuts: [-8, -6, -4, -2, 0],
    names: [
      "Extreme",
      "Very unstable",
      "Unstable",
      "Slightly",
      "Neutral",
      "Stable",
    ],
    min: -12,
    max: 10,
  },
  dew: {
    what: "How much moisture is in the air near the ground. Storms want at least the upper 50s; the 60s and 70s feed the strongest ones.",
    cuts: [13, 16, 19, 22],
    names: ["Dry", "Marginal", "Moist", "Very moist", "Tropical"],
    min: -10,
    max: 26,
  },
  stp: {
    what: "Fuel, spin and shear rolled into one tornado number. Most strong tornadoes happen when it is 1 or more. This is our simplified version.",
    cuts: [0.5, 1, 2, 3],
    names: ["Low", "Marginal", "Elevated", "High", "Extreme"],
    max: 5,
  },
  cin: {
    what: "The lid: warm air aloft that stops storms from starting. A weak lid lets them pop up anywhere; a strong one holds everything down until something breaks it.",
    cuts: [25, 50, 125, 200],
    names: ["None", "Weak", "Moderate", "Strong", "Very strong"],
    max: 300,
  },
  lapse: {
    what: "How fast the air cools between about 10,000 and 18,000 feet. Above 7 °C per km means steep, unstable air and a better chance of large hail.",
    cuts: [5.5, 7, 8],
    names: ["Weak", "Average", "Steep", "Very steep"],
    min: 3,
    max: 9.5,
  },
  base: {
    what: "How high the bottom of a storm's cloud would be. Bases under about 3,300 feet make it easier for a tornado to reach the ground.",
    cuts: [1000, 2000, 3000],
    names: ["Low", "Medium", "High", "Very high"],
    max: 4000,
  },
  frz: {
    what: "The height where the air drops to freezing. When it's low, hail has less time to melt on the way down.",
    cuts: [2500, 3500, 4300],
    names: ["Low", "Medium", "High", "Very high"],
    max: 5500,
  },
};

/** Where a value sits on its meter, 0 to 1, and the name of the step it's in. */
export function onMeter(key: string, v: number) {
  const g = GUIDE[key];
  const lo = g.min ?? 0;
  const at = (x: number) => Math.min(1, Math.max(0, (x - lo) / (g.max - lo)));
  return {
    at: at(v),
    cuts: g.cuts.map(at),
    name: g.names[g.cuts.filter((c) => v >= c).length],
  };
}

export const STATE_TONE: Record<Check["state"], Pastel> = {
  ready: "coral",
  close: "yellow",
  missing: "mint",
};
