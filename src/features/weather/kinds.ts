/** Every condition the icons can show, and the one NWS wording stands for. */
export const KINDS = [
  "clear-day",
  "clear-night",
  "mostly-sunny",
  "mostly-clear",
  "partly-day",
  "partly-night",
  "mostly-cloudy-day",
  "mostly-cloudy-night",
  "cloudy",
  "fog",
  "haze",
  "smoke",
  "dust",
  "wind",
  "drizzle",
  "chance-rain-day",
  "chance-rain-night",
  "rain",
  "heavy-rain",
  "tstorm",
  "tstorm-day",
  "tstorm-night",
  "severe",
  "snow",
  "heavy-snow",
  "flurries",
  "chance-snow-day",
  "chance-snow-night",
  "sleet",
  "freezing-rain",
  "mix",
  "hail",
  "hot",
  "cold",
  "tornado",
] as const;
export type Kind = (typeof KINDS)[number];

const CHANCE = /chance|slight|isolated|scattered|patchy|periods/;

/** The animated scene for NWS wording ("Chance Showers And Thunderstorms", "Mostly Sunny", ...). */
export function kindFor(short: string, isDay: boolean): Kind {
  const t = short.toLowerCase();
  const dn = (d: Kind, n: Kind) => (isDay ? d : n);
  if (/tornado|funnel/.test(t)) return "tornado";
  if (t.includes("thunder") || t.includes("t-storm")) {
    if (t.includes("severe")) return "severe";
    return CHANCE.test(t) ? dn("tstorm-day", "tstorm-night") : "tstorm";
  }
  if (/blizzard|heavy snow|snow squall/.test(t)) return "heavy-snow";
  if (/freezing (rain|drizzle)|ice storm|glaze/.test(t)) return "freezing-rain";
  if (/sleet|ice pellets/.test(t)) return "sleet";
  if (
    /rain and snow|snow and rain|wintry mix|rain\/snow|snow\/rain|mix/.test(t)
  )
    return "mix";
  if (t.includes("hail")) return "hail";
  if (t.includes("flurr")) return "flurries";
  if (t.includes("snow"))
    return CHANCE.test(t) ? dn("chance-snow-day", "chance-snow-night") : "snow";
  if (/heavy rain|torrential/.test(t)) return "heavy-rain";
  if (t.includes("drizzle")) return "drizzle";
  if (/rain|shower/.test(t))
    return CHANCE.test(t) ? dn("chance-rain-day", "chance-rain-night") : "rain";
  if (t.includes("smoke")) return "smoke";
  if (/dust|sand|blowing/.test(t)) return "dust";
  if (t.includes("haze")) return "haze";
  if (/fog|mist/.test(t)) return "fog";
  if (/wind|breezy|blustery|gust/.test(t)) return "wind";
  if (/\bhot\b|heat/.test(t)) return "hot";
  if (/\bcold\b|frigid|bitter/.test(t)) return "cold";
  if (/mostly cloudy|considerable cloud|increasing cloud/.test(t))
    return dn("mostly-cloudy-day", "mostly-cloudy-night");
  if (/partly|decreasing cloud|becoming sunny|clearing/.test(t))
    return dn("partly-day", "partly-night");
  if (/cloudy|overcast/.test(t)) return "cloudy";
  if (t.includes("mostly sunny")) return "mostly-sunny";
  if (t.includes("mostly clear")) return "mostly-clear";
  return dn("clear-day", "clear-night");
}
