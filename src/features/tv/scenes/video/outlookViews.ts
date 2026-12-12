/**
 * What the Three Day Severe Risk video shows (Jay's Social Corner). Pure, so the scene list can
 * size a clip without loading the scene. The overview is the categorical outlook for three days;
 * a hazard view walks likelihood then intensity for today and tomorrow, because the Storm
 * Prediction Center issues hazard maps only for Days 1 and 2 and Day 3 as one combined risk.
 */
export type View = "all" | "torn" | "hail" | "wind";

export const VIEW_CHOICES: [View, string][] = [
  ["all", "Overview (all severe hazards)"],
  ["torn", "Tornado likelihood and intensity"],
  ["hail", "Hail likelihood and intensity"],
  ["wind", "Wind likelihood and intensity"],
];

export const HAZARD_NAME: Record<Exclude<View, "all">, string> = {
  torn: "Tornado",
  hail: "Hail",
  wind: "Wind",
};

export type StepKind = "cat" | "like" | "int" | "comb";
export type Step = {
  /** 0 today, 1 tomorrow, 2 day 3. */
  day: number;
  kind: StepKind;
  url: string;
  /** Seconds on screen. */
  len: number;
  /** Seconds from the end of the intro. */
  at: number;
};

export const INTRO = 0.6;
const TAIL = 0.8;

export const asView = (v: unknown): View =>
  v === "torn" || v === "hail" || v === "wind" ? v : "all";

export function stepsFor(view: View): Step[] {
  const raw: Omit<Step, "at">[] =
    view === "all"
      ? [1, 2, 3].map((d) => ({
          day: d - 1,
          kind: "cat" as const,
          url: `/api/spc/outlook?day=${d}`,
          len: 4.8,
        }))
      : [
          ...[1, 2].flatMap((d) => [
            {
              day: d - 1,
              kind: "like" as const,
              url: `/api/spc/outlook?day=${d}&hazard=${view}`,
              len: 3.4,
            },
            {
              day: d - 1,
              kind: "int" as const,
              url: `/api/spc/outlook?day=${d}&hazard=${view}&intensity=1`,
              len: 3.0,
            },
          ]),
          {
            day: 2,
            kind: "comb" as const,
            url: "/api/spc/outlook?day=3",
            len: 3.8,
          },
        ];
  let at = 0;
  return raw.map((s) => {
    const out = { ...s, at };
    at += s.len;
    return out;
  });
}

/** Whole clip length in seconds for a view. */
export function threeDayClip(view: View): number {
  const s = stepsFor(view);
  const last = s[s.length - 1];
  return Math.ceil(INTRO + last.at + last.len + TAIL);
}
