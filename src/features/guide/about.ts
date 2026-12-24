/**
 * One line on each page for the intro guides (tap a page chip to read it), and the
 * interests the guest showcase offers to pick from.
 */
export const ABOUT: Record<string, string> = {
  "": "Your start screen: the Weather Clock with conditions and the week's highs, the Weather Center TV (live radar, outlooks, warnings and the SSWXCon score, playing on its own) and the Panorama, then Weather News, SSWX News and App Updates.",
  dashboard:
    "The full picture for your place: now, hourly, 10 days, radar and alerts, with cards you can rearrange.",
  "daily-brief":
    "Today in a minute: what to expect and what to watch, emailed each morning if you like.",
  "forecast-discussion":
    "Your NWS office's forecast discussion, with a plain-words version beside the original.",
  "aqi-pollen":
    "Air quality and pollen for your place, and what's driving them.",
  "mosquito-index":
    "How bad mosquitoes should be, from temperature, humidity, rain, wind and your area's own mosquito season.",
  "daylight-tracker":
    "Sunrise, sunset and how much daylight you're gaining or losing.",
  "wx-games":
    "Weatherdle (a new weather word every day, with a free hint), a forecast game scored against what actually happens, and weather trivia.",
  leaderboard: "Everyone's points from the games and trivia.",
  "weekly-polls": "A new weather question every week, with the results live.",
  sswxcon:
    "How stormy the whole country is right now, on one 0–250 score, and what's driving it.",
  "warnings-reports":
    "Every live warning and watch on one map, with storm reports as they come in.",
  "spc-probability":
    "SPC's outlooks for days 1–8: threat levels, tornado, hail and wind chances and their intensity.",
  "mesoscale-discussions":
    "SPC's short-fused discussions: what forecasters are watching in the next few hours.",
  "atmospheric-ingredients":
    "What storms are built from at your place, hour by hour: a plain verdict, a live storm engine, hazard odds and each day's best hour.",
  "storm-timing-index":
    "When storms are most dangerous where you are, for how long, and whether it's after dark.",
  "tropical-outlook":
    "NHC's outlook, every active storm with its cone and graphics, model tracks side by side (NOAA and Google DeepMind), a storm globe, satellite, worldwide storms and every past season.",
  "hazards-droughts":
    "CPC's 3 to 14 day hazards, live power outages by county from the utilities' own maps, and the U.S. Drought Monitor and outlook, with your state's drought trend.",
  "flooding-outlook":
    "Excessive rainfall risk, the last 7 days of rain, the River Outlook (search any river or town) and flood alerts.",
  "fire-weather":
    "SPC's fire outlooks, active fires with containment, and red flag warnings.",
  "winter-center":
    "The winter map with snow and ice odds, the last 7 days of snow, the U.S. winter index, winter alerts and local temperatures.",
  "storm-chasing-outlook":
    "The day's two best chase targets, at least 125 miles apart, with their score, timing, storm mode, the parameters behind them, how the day could bust, and the year's best days.",
  "severe-weather-history":
    "Every surveyed tornado track and every severe warning since 2008, by year, window or your own dates and states. Tap any track or warning for where and when, Multi Select to compare, and share the map with the details. The tracks show the moment it opens. Plus the Tornado Database: has a tornado ever hit your town? Every path in every county since 1950.",
  "radar-model-runs":
    "The Jet Stream Globe, live radar with a storm tracker (tap a storm for its path, or your town for when it arrives), and HRRR, RRFS, GFS, Euro and RRFS Ensemble maps drawn from the models' own files, with a side by side model comparison. Every run shares as a sharp picture.",
  stormscope:
    "Real radar scans in 3D: reflectivity, rotation and storm-relative velocity from NOAA Level II data.",
  "satellite-studio":
    "Live GOES-19 satellite in six views with a two-hour loop, radar and risk on top, and every band explained.",
  "river-flood-gauges":
    "Every river gauge in the country on a map you can play five days ahead, the worst rivers, floods on the way, and what the water reaches at each height.",
  "3d-soundings":
    "Balloon and model soundings as a Skew-T, a hodograph and a 3D column you can spin.",
  "star-gazing":
    "Tonight's viewing score: clouds, moon, darkness and what's worth looking at.",
  astronomy: "The moon, the planets and what's up in the sky.",
  "aurora-center":
    "Where the aurora could reach tonight, the Kp forecast and the solar wind.",
  "lightning-monitoring":
    "A lightning scope around your place: how close it is, when it could arrive, when it's safe to go back out, and the busiest storms in the country.",
  "earth-watch":
    "The whole planet live on a 3D globe: satellite, radar, wind, rain and snow, infrared, air mass, snow cover, ocean temperature, sea ice and night lights, with Earth's most severe events, each with its own picture to share.",
  climatology:
    "Tornado, lightning and hurricane climatology, with SPC's outbreak archive, environment browser and climatology maps.",
  "weather-glossary": "Any weather word explained in plain language.",
  "free-content-library": "Free lessons and guides on how weather works.",
  "on-this-day":
    "Today's date in weather history: one big tornado day, hurricane or windstorm from the past, told like a story, with that day's tracks and reports mapped and photos when there are any. A new one every day.",
  "climate-extremes":
    "The hottest, coldest and windiest places in the country right now, today's high and low, and every record set this week.",
  "weather-patterns":
    "What already happened (yesterday, the week, the month, the season) in plain words with the numbers behind it.",
  extras:
    "Weather Engines drawn like SPC outlooks (ProbTor, STP, SCP, derecho, Lightning Surge, First Storms, Severe Analogs, Boundary Collisions and more), outdoor engines for sunsets, rainbows, deer and fishing, the Storm Visualizer and Particle Morph.",
  "disaster-response":
    "Organizations that help after storms and how to give to them or help them, plus a map of emergency shelters near you.",
  donate:
    "Support StormSync with a one-time or monthly gift of any amount, and join the supporters wall.",
  profile: "Your places, your badges and your titles.",
  settings: "Your menus, Quick Menu, theme and this tour, any time.",
  notifications:
    "Which alerts reach your phone, for which places, and your quiet hours.",
  join: "The plans, and add any single page to yours.",
  faq: "Answers to the questions people ask most.",
  contact: "Send us a message; it reaches the team straight away.",
  "tornado-archive":
    "Replay famous tornadoes: radar, warnings, the damage path and reports, minute by minute.",
  "chasing-log":
    "Log a chase: pick the day's storms or draw your route, and replay it against the radar.",
};

/** The showcase's "What brings you here?" choices, each with the pages it suggests. */
export const INTERESTS: {
  id: string;
  icon: string;
  label: string;
  pages: string[];
}[] = [
  {
    id: "severe",
    icon: "CloudLightning",
    label: "Severe storms",
    pages: [
      "sswxcon",
      "warnings-reports",
      "spc-probability",
      "storm-timing-index",
    ],
  },
  {
    id: "chase",
    icon: "Car",
    label: "Storm chasing",
    pages: [
      "storm-chasing-outlook",
      "atmospheric-ingredients",
      "chasing-log",
      "tornado-archive",
    ],
  },
  {
    id: "tropics",
    icon: "Orbit",
    label: "Hurricanes",
    pages: ["tropical-outlook", "flooding-outlook", "river-flood-gauges"],
  },
  {
    id: "winter",
    icon: "Snowflake",
    label: "Winter",
    pages: ["winter-center", "hazards-droughts"],
  },
  {
    id: "sky",
    icon: "Telescope",
    label: "Night sky",
    pages: [
      "star-gazing",
      "aurora-center",
      "astronomy",
      "lightning-monitoring",
    ],
  },
  {
    id: "daily",
    icon: "MapPin",
    label: "My daily forecast",
    pages: ["dashboard", "daily-brief", "aqi-pollen", "daylight-tracker"],
  },
  {
    id: "learn",
    icon: "GraduationCap",
    label: "Learning & games",
    pages: [
      "wx-games",
      "on-this-day",
      "weather-glossary",
      "free-content-library",
      "climatology",
    ],
  },
];
