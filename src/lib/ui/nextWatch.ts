/**
 * What is worth watching next, by season (W5-33).
 *
 * A quiet page is good news, but a blank one looks broken. These pick one real thing that is
 * likely to be active, from the calendar, and say where to look. Months are the typical season in
 * the lower 48: spring severe (March to June), tropics (July to November), winter (December to
 * February).
 */
export type Quiet = "warnings" | "mds" | "tropical" | "lightning";
export type Next = {
  title: string;
  line: string;
  links: { href: string; label: string }[];
};

type Season = "spring" | "summer" | "tropics" | "winter";

export function seasonOf(month: number): Season {
  if (month >= 2 && month <= 4) return "spring"; // March to May
  if (month === 5 || month === 6) return "summer"; // June, July
  if (month >= 7 && month <= 10) return "tropics"; // August to November
  return "winter"; // December to February
}

const OUTLOOK = { href: "/spc-probability", label: "SPC risk today" };
const CHASE = { href: "/storm-chasing-outlook", label: "Chase outlook" };
const TROPICS = { href: "/tropical-outlook", label: "Tropical outlook" };
const WINTER = { href: "/winter-center", label: "Winter Center" };
const HISTORY = {
  href: "/severe-weather-history",
  label: "Severe weather history",
};
const SPACE = { href: "/satellite-studio", label: "Satellite Studio" };

/** The suggestion for a quiet page at a date (month index 0 to 11). */
export function nextWatch(kind: Quiet, month: number): Next {
  const season = seasonOf(month);
  const ahead: Record<Season, Next["links"]> = {
    spring: [OUTLOOK, CHASE],
    summer: [OUTLOOK, TROPICS],
    tropics: [TROPICS, OUTLOOK],
    winter: [WINTER, OUTLOOK],
  };
  const why: Record<Season, string> = {
    spring:
      "Spring is peak severe season, so storms can build fast. Check where they are likely next.",
    summer:
      "Summer storms pop up in the afternoon heat, and the tropics are waking up.",
    tropics:
      "The tropics are the next thing to watch, with the Atlantic at its busiest.",
    winter: "Winter systems are the next thing to watch.",
  };
  switch (kind) {
    case "warnings":
      return {
        title: "No active warnings",
        line: `Nothing is warned right now. ${why[season]}`,
        links: ahead[season],
      };
    case "mds":
      return {
        title: "No active discussions",
        line: `The Storm Prediction Center writes one when a storm area may need a watch. ${why[season]}`,
        links: [...ahead[season].slice(0, 1), HISTORY],
      };
    case "tropical":
      return {
        title: "The tropics are quiet",
        line:
          season === "tropics" || season === "summer"
            ? "No named storms right now, which is welcome in season. Look at the basin from space, or back at past storms below."
            : "Hurricane season starts June 1 in the Atlantic and May 15 in the East Pacific. Until then, look at the basin from space, or back at past storms below.",
        links: [SPACE, ahead[season][0]!],
      };
    case "lightning":
      return {
        title: "No lightning near you",
        line: `A quiet sky around you. ${why[season]}`,
        links: ahead[season],
      };
  }
}
