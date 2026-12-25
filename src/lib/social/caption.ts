import type { BrandKit } from "./kit";

/**
 * Captions and hashtags for a post (upgrade 12.1, zzw8:1), written from the words really on the
 * page. Nothing here states a fact of its own: the facts are the page's, the rest is an opening, a
 * question and where to see it live, so it is true on a quiet day too.
 */
export type Words = {
  kick: string;
  title: string;
  sub: string;
  lines: string[];
};

type Topic = { id: string; is: RegExp; tags: string[]; asks: string[] };
/** First match wins, so the narrow ones come first. */
const TOPICS: Topic[] = [
  {
    id: "chase",
    is: /chase|chasing|how close/i,
    tags: ["StormChasing", "Tornado", "SevereWeather"],
    asks: [
      "Would you have driven there?",
      "Where would you have set up?",
      "Good call or bad call? Tell us.",
    ],
  },
  {
    id: "tornado",
    is: /tornado|outbreak/i,
    tags: ["Tornado", "SevereWeather", "TornadoSafety"],
    asks: [
      "What's the closest one has ever come to you?",
      "Where is your safe place? Say it out loud.",
      "Who should see this tonight? Tag them.",
    ],
  },
  {
    id: "hail",
    is: /hail/i,
    tags: ["Hail", "SevereWeather"],
    asks: [
      "What's the biggest hail you've ever seen?",
      "Is your car outside?",
      "Got a hail photo? Drop it below.",
    ],
  },
  {
    id: "lightning",
    is: /lightning|thunder/i,
    tags: ["Lightning", "Thunderstorm"],
    asks: [
      "Can you hear any thunder where you are?",
      "Love it or hide from it?",
      "Got a lightning shot? Show us.",
    ],
  },
  {
    id: "tropics",
    is: /hurricane|tropical|cone|ace race|atlantic/i,
    tags: ["Hurricane", "Tropics", "HurricaneSeason"],
    asks: [
      "Near the coast? Is your plan ready?",
      "Do you know your evacuation zone?",
      "Which one do you remember most?",
    ],
  },
  {
    id: "fire",
    is: /fire|smoke/i,
    tags: ["Wildfire", "FireWeather"],
    asks: [
      "Can you see or smell smoke where you are?",
      "How does the sky look at your place?",
      "Know someone nearby? Send them this.",
    ],
  },
  {
    id: "winter",
    is: /snow|winter|ice|blizzard|freez|wind chill/i,
    tags: ["Snow", "WinterWeather"],
    asks: [
      "How much is on the ground at your place?",
      "Snow day or no way?",
      "Show us your yard.",
    ],
  },
  {
    id: "flood",
    is: /flood|river|rain|moisture|atmospheric/i,
    tags: ["Flooding", "Rain", "TurnAroundDontDrown"],
    asks: [
      "How much is in your rain gauge?",
      "Is it raining where you are?",
      "Which road near you always floods first?",
    ],
  },
  {
    id: "warnings",
    is: /warn|alert|hazard/i,
    tags: ["WeatherAlert", "SevereWeather"],
    asks: [
      "Is your county on it?",
      "Do your alerts work? Check them today.",
      "Who should see this right now?",
    ],
  },
  {
    id: "severe",
    is: /spc|severe|risk|sswxcon|sounding|storm|gust|wind/i,
    tags: ["SevereWeather", "Forecast"],
    asks: [
      "Is your town in it?",
      "Who's keeping an eye on the sky?",
      "Where are you watching from?",
    ],
  },
  {
    id: "sky",
    is: /sunset|star|aurora|moon|night sky|daylight|sun/i,
    tags: ["SkyWatching", "NatureLovers"],
    asks: [
      "Going out to look? Show us what you get.",
      "Clear or cloudy where you are?",
      "Who are you watching it with?",
    ],
  },
  {
    id: "drought",
    is: /drought|dry/i,
    tags: ["Drought", "Climate"],
    asks: [
      "How does your yard look right now?",
      "When did you last get a good soaking?",
      "Is it this dry where you are?",
    ],
  },
  {
    id: "fall",
    is: /fall color|foliage|leaves/i,
    tags: ["FallColors", "FallFoliage"],
    asks: [
      "Have your leaves turned yet?",
      "Best leaf drive near you? Tell us.",
      "Show us your best fall photo.",
    ],
  },
  {
    id: "past",
    is: /this day|histor|record|climat|season|year|wrapped|yesterday/i,
    tags: ["WeatherHistory", "Climate"],
    asks: [
      "Do you remember this one?",
      "Where were you?",
      "What's the wildest weather you've lived through?",
    ],
  },
  {
    id: "heat",
    is: /heat|temp|hot|cold|front|highs?\b|lows?\b|warm|chill/i,
    tags: ["Temperature", "Forecast"],
    asks: [
      "What does your thermometer say?",
      "Too hot, too cold or just right?",
      "Shorts or a coat today?",
    ],
  },
  {
    id: "sat",
    is: /satellite|globe|earth/i,
    tags: ["Satellite", "EarthFromSpace"],
    asks: [
      "Can you find your town from up here?",
      "What's the first thing you notice?",
      "Look closely. What do you see?",
    ],
  },
];
const ANY: Topic = {
  id: "weather",
  is: /./,
  tags: ["Forecast"],
  asks: [
    "What's it doing outside your window?",
    "Where are you watching from?",
    "What's it like where you are?",
  ],
};

const STATES =
  "AL Alabama|AK Alaska|AZ Arizona|AR Arkansas|CA California|CO Colorado|CT Connecticut|DE Delaware|FL Florida|GA Georgia|HI Hawaii|ID Idaho|IL Illinois|IN Indiana|IA Iowa|KS Kansas|KY Kentucky|LA Louisiana|ME Maine|MD Maryland|MA Massachusetts|MI Michigan|MN Minnesota|MS Mississippi|MO Missouri|MT Montana|NE Nebraska|NV Nevada|NH New Hampshire|NJ New Jersey|NM New Mexico|NY New York|NC North Carolina|ND North Dakota|OH Ohio|OK Oklahoma|OR Oregon|PA Pennsylvania|RI Rhode Island|SC South Carolina|SD South Dakota|TN Tennessee|TX Texas|UT Utah|VT Vermont|VA Virginia|WA Washington|WV West Virginia|WI Wisconsin|WY Wyoming"
    .split("|")
    .map((x) => [x.slice(0, 2), x.slice(3)] as const);

/** States named on the page ("Tulsa, OK", "Kansas"), in the order they come, three at most. */
export function statesIn(text: string): string[] {
  const at = new Map<string, number>();
  // West Virginia first, or its last word would count as Virginia.
  let rest = text;
  for (const [code, name] of [...STATES].sort(
    (a, b) => b[1].length - a[1].length,
  )) {
    const i = rest.search(new RegExp(`\\b${name}\\b(?! (City|D\\.?C))`, "i"));
    if (i >= 0) {
      at.set(code, i);
      rest = rest.replace(new RegExp(`\\b${name}\\b`, "gi"), (m) =>
        " ".repeat(m.length),
      );
    }
    const c = text.search(new RegExp(`, ${code}\\b`));
    if (c >= 0) at.set(code, Math.min(at.get(code) ?? Infinity, c));
  }
  return [...at]
    .sort((a, b) => a[1] - b[1])
    .slice(0, 3)
    .map(([c]) => c);
}

export const topicOf = (about: string) =>
  TOPICS.find((t) => t.is.test(about)) ?? ANY;

/** Names that are written in capitals; two-letter words (TX, PM) always keep theirs. */
const CAPS = new Set(
  "NOAA NWS SPC NHC WPC CPC SSWX SSWXCON NASA GOES NEXRAD MRMS HRRR RRFS GFS NAM NBM RAP ECMWF CAPE ACE UTC CST CDT EST EDT MST MDT PST PDT USA USGS NIFC MPH EF0 EF1 EF2 EF3 EF4 EF5".split(
    " ",
  ),
);
/** "DAY 1 SEVERE OUTLOOK" → "Day 1 Severe Outlook": shouting is for the picture, not the caption. */
export const calm = (t: string) =>
  t
    .replace(/\p{Lu}[\p{Lu}\d'’]{2,}/gu, (w) =>
      CAPS.has(w) ? w : w[0] + w.slice(1).toLowerCase(),
    )
    // One letter on its own was only ever shouting along ("A WEEK").
    .replace(/(?<=\p{Ll} )A(?= \p{Lu})/gu, "a");
const stop = (t: string) => (/[.!?…:]$/.test(t) ? t : `${t}.`);

export type Caption = { texts: string[]; tags: string[] };
/** The first wording with its hashtags, ready to paste. */
export const plain = (c: Caption) =>
  `${c.texts[0]}\n\n${c.tags
    .slice(0, 8)
    .map((t) => `#${t}`)
    .join(" ")}`;

export function captionOf(i: {
  scene: {
    id: string;
    name: string;
    group: string;
    title: string;
    sub?: string;
  };
  words: Words | null;
  place?: string;
  kit: Pick<BrandKit, "site" | "tags">;
}): Caption {
  const { scene, kit } = i;
  const w = i.words;
  const title = calm(
    w?.title || scene.title || scene.name.replace(/ \(.*/, ""),
  );
  // The page's second line, or its next biggest sentence that isn't the title over again.
  const fact = calm(
    w?.sub ||
      w?.lines.find(
        (t) =>
          t.length > 18 &&
          /\s/.test(t) &&
          !title.toLowerCase().includes(t.toLowerCase()),
      ) ||
      scene.sub ||
      "",
  );
  const topic = topicOf(`${scene.id} ${scene.name} ${scene.title}`);
  const live = kit.site ? `Live, any time: ${kit.site}` : "";
  const join = (...p: (string | false | undefined)[]) =>
    p.filter(Boolean).join("\n\n");
  const where = i.place ? `${title} for ${i.place.split(",")[0]}` : title;
  const texts = [
    join(stop(where), fact && stop(fact), topic.asks[0], live),
    join(`${topic.asks[1]}`, stop(fact ? `${where}: ${fact}` : where), live),
    join(fact ? stop(fact) : stop(where), topic.asks[2], live),
  ];
  const said = [i.place, title, fact, ...(w?.lines ?? [])].join(" · ");
  const own = kit.tags
    .split(/\s+/)
    .map((t) => t.replace(/^#/, ""))
    .filter(Boolean);
  const seen = new Set<string>();
  const tags = [
    ...topic.tags,
    // The tags local weather people really use: #NCwx, #OKwx.
    ...statesIn(said).map((c) => `${c}wx`),
    "Weather",
    ...own,
  ].filter((t) => {
    const k = t.toLowerCase();
    return !seen.has(k) && !!seen.add(k);
  });
  return { texts, tags: tags.slice(0, 12) };
}
