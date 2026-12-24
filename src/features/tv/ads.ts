/** The TV's ads for the StormSync apps (screens and pinned widgets), with real screens from each. */
export type Brand = "weather" | "academy" | "studio";
export type Ad = {
  brand: Brand;
  kick: string;
  title: string;
  sub: string;
  points: string[];
  shots: string[];
  /** One line for the small widget version. */
  short: string;
};

export const BRANDS: Record<
  Brand,
  {
    name: string;
    url: string;
    logo: string;
    accent: string;
    accent2: string;
    cta: string;
  }
> = {
  weather: {
    name: "StormSync Weather Center",
    url: "weather.sswx.space",
    logo: "/brand/sswx-logo-288.webp",
    accent: "#f5c86b",
    accent2: "#4cc9f0",
    cta: "Free to start",
  },
  academy: {
    name: "StormSync Academy",
    url: "academy.sswx.space",
    logo: "/tv/ads/academy-logo.webp",
    accent: "#f0c14b",
    accent2: "#a78bfa",
    cta: "Join free",
  },
  studio: {
    name: "StormSync Studio",
    url: "studio.sswx.space",
    logo: "/brand/sswx-logo-288.webp",
    accent: "#e0b45a",
    accent2: "#c084fc",
    cta: "Free site scan",
  },
};

const s = (n: string) => `/tv/ads/${n}.webp`;

export const ADS: Ad[] = [
  {
    brand: "weather",
    kick: "StormSync Weather Center",
    title: "Every Storm. One App.",
    sub: "Live radar, outlooks, warnings and more than 40 weather tools, built for your phone.",
    points: [
      "Live radar and HRRR, RRFS, GFS and Euro model runs",
      "Earth Watch: the whole planet on a 3D globe",
      "SPC outlooks, the SSWXCon score and live warnings",
      "Alerts for the places you save",
    ],
    shots: [s("wx-radar"), s("wx-earth"), s("wx-home")],
    short: "Live radar, outlooks and 40+ weather tools",
  },
  {
    brand: "weather",
    kick: "StormSync Weather Center",
    title: "Severe Weather, Decoded.",
    sub: "Know what's coming, how bad it could get, and where.",
    points: [
      "SPC risk by tornado, hail and wind",
      "The SSWXCon threat score, live",
      "Tornado Archive: history's tornadoes replayed",
      "Storm Chasing Outlook with daily targets",
    ],
    shots: [s("wx-spc"), s("wx-tv"), s("wx-archive")],
    short: "SPC risks, SSWXCon and the Tornado Archive",
  },
  {
    brand: "weather",
    kick: "StormSync Weather Center",
    title: "See Inside the Storm.",
    sub: "Tools the pros use, made simple enough for anyone.",
    points: [
      "Immersive 3D soundings, Skew-T and hodograph",
      "StormScope: radar volumes in true 3D",
      "Weather Patterns: what happened, in plain words",
      "Weather Engines for tornadoes, lightning and more",
    ],
    shots: [s("wx-snd"), s("wx-scope"), s("wx-patterns")],
    short: "3D soundings, StormScope and weather engines",
  },
  {
    brand: "academy",
    kick: "StormSync Academy",
    title: "Learn the Sky From the People Who Chase It.",
    sub: "Masterclasses and courses on weather, chasing and forecasting.",
    points: [
      "Masterclasses and full courses",
      "Lessons, quizzes and certificates",
      "No equations to memorize",
      "Read in English or Spanish",
    ],
    shots: [s("academy-home"), s("academy-catalog"), s("academy-course")],
    short: "Weather courses from the people who chase it",
  },
  {
    brand: "academy",
    kick: "StormSync Academy",
    title: "Courses That Build Real Skills.",
    sub: "Forecasting, storm chasing and storm photography, one lesson at a time.",
    points: [
      "Learn at your own pace",
      "Earn certificates as you finish",
      "Start with a free Spark Class",
      "New courses on the way",
    ],
    shots: [s("academy-catalog"), s("academy-course"), s("academy-home")],
    short: "Lessons, quizzes and certificates",
  },
  {
    brand: "academy",
    kick: "StormSync Academy",
    title: "Part of the SSWX Family.",
    sub: "The Academy is one part of StormSync Media.",
    points: [
      "StormSync Weather Center",
      "SSWX Sports",
      "StormSync Studio",
      "One family, built by storm chasers",
    ],
    shots: [s("academy-products"), s("academy-home"), s("academy-catalog")],
    short: "Start learning free at academy.sswx.space",
  },
  {
    brand: "studio",
    kick: "StormSync Studio",
    title: "Anything You Need Online, Fast.",
    sub: "Websites, apps, branding, marketing and tech support from one small, fast team.",
    points: [
      "Websites live in 5 to 10 days",
      "Apps, branding and marketing",
      "Prices up front, always",
      "Cheaper and faster than an agency",
    ],
    shots: [s("studio-home"), s("studio-services"), s("studio-work")],
    short: "Websites and apps, live in days",
  },
  {
    brand: "studio",
    kick: "StormSync Studio",
    title: "Clear Prices. No Surprises.",
    sub: "Every package is priced up front.",
    points: [
      "Packages from $68.77",
      "A 25% deposit starts any project",
      "You own everything",
      "Speed guarantee",
    ],
    shots: [s("studio-pricing"), s("studio-services"), s("studio-work")],
    short: "Clear prices, no surprises",
  },
  {
    brand: "studio",
    kick: "StormSync Studio",
    title: "How Healthy Is Your Website?",
    sub: "Get an instant score for speed, SEO, mobile and security, plus exactly what to fix.",
    points: [
      "Free website scan",
      "Built by StormSync: real projects, live links",
      "Founding Client pricing",
      "Begin your project online",
    ],
    shots: [s("studio-scan"), s("studio-work"), s("studio-home")],
    short: "Free website health scan",
  },
];
