import { METRIC_NAMES } from "@/lib/badges";

/** The longest goal the database takes. */
export const MAX_GOAL = 1_000_000;
const n = (x: number) => x.toLocaleString("en-US");
const s = (x: number, one: string, many = `${one}s`) =>
  `${n(x)} ${x === 1 ? one : many}`;

/**
 * Every rule a badge can have: what the workshop calls it, a goal to start from, and the sentence
 * it writes on the badge. Rules without a goal are yes or no.
 */
export const RULES: Record<
  string,
  { name: string; goal?: number; says: (g: number) => string }
> = {
  days: {
    name: "Opening the app on different days",
    goal: 14,
    says: (g) => `Checked the weather here on ${s(g, "different day")}.`,
  },
  streak: {
    name: "Opening the app days in a row",
    goal: 14,
    says: (g) => `Checked in ${s(g, "day")} in a row.`,
  },
  pages: {
    name: "Visiting different pages",
    goal: 20,
    says: (g) => `Visited ${s(g, "different page")}.`,
  },
  page: {
    name: "Using one page on different days",
    goal: 10,
    says: () => "",
  },
  trivia: {
    name: "Trivia answers right",
    goal: 50,
    says: (g) => `Answered ${s(g, "trivia question")} right.`,
  },
  guesses: {
    name: "Forecasts in the Wx Game",
    goal: 25,
    says: (g) => `Made ${s(g, "forecast")} in the Wx Game.`,
  },
  points: {
    name: "Game points",
    goal: 1000,
    says: (g) => `Earned ${s(g, "game point")}.`,
  },
  titles: {
    name: "Wx Game titles won",
    goal: 1,
    says: (g) =>
      g === 1 ? "Won a Wx Game title." : `Won ${n(g)} Wx Game titles.`,
  },
  votes: {
    name: "Voting in weekly polls",
    goal: 10,
    says: (g) => `Voted in ${s(g, "weekly poll")}.`,
  },
  chases: {
    name: "Chases logged",
    goal: 5,
    says: (g) => `Logged ${s(g, "chase")}.`,
  },
  tornadoes: {
    name: "Tornadoes in logged chases",
    goal: 3,
    says: (g) =>
      g === 1
        ? "Logged a chase with a tornado."
        : `Logged chases with ${n(g)} tornadoes between them.`,
  },
  miles: {
    name: "Miles of logged chases",
    goal: 1000,
    says: (g) => `Logged ${s(g, "mile")} of chasing.`,
  },
  referrals: {
    name: "Bringing friends",
    goal: 1,
    says: (g) => `Brought ${s(g, "friend")} to StormSync.`,
  },
  member_days: {
    name: "Days as a member",
    goal: 180,
    says: (g) => `A StormSync member for ${s(g, "day")}.`,
  },
  alerts: {
    name: "Turning on weather alerts",
    says: () => "Turned on weather alerts.",
  },
  push: {
    name: "Turning on push alerts",
    says: () => "Turned on push alerts on a phone or computer.",
  },
  brief: {
    name: "Signing up for the Daily Brief",
    says: () => "Signed up for the Daily Brief.",
  },
  paid: {
    name: "Being on a paid plan",
    says: () => "Backs StormSync with a paid plan.",
  },
  yearly: {
    name: "Being on a yearly plan",
    says: () => "Chose a yearly plan.",
  },
  founding: {
    name: "Joining in 2026",
    says: () => "Joined StormSync Weather in 2026, its launch year.",
  },
};

/** Whether the database counts this ("trivia", or "page:radar" for one page). */
export const isMetric = (m: string) =>
  /^page:[a-z0-9-]{1,48}$/.test(m) ||
  (m !== "page" && Object.hasOwn(METRIC_NAMES, m) && Object.hasOwn(RULES, m));

/** The rule in one sentence, as it stands on the badge. `page` is the page's own name. */
export function ruleWords(metric: string, goal: number, page?: string) {
  if (metric.startsWith("page:"))
    return `Opened ${page ?? `/${metric.slice(5)}`} on ${s(goal, "different day")}.`;
  return RULES[metric]?.says(goal) ?? "";
}
