/**
 * Every launch page, grouped the way the menus show them. Post-launch items
 * (Raffles, FairWeather, Personal Warnings, Storefront, Members Suite...) are
 * deliberately absent until their phase starts. `phase` tells PhaseNotice
 * where the page stands; `adminOnly` hides a page from everyone else.
 */
export interface NavPage {
  slug: string;
  label: string;
  icon: string;
  phase: string;
  adminOnly?: boolean;
}
export interface NavGroup {
  id: string;
  label: string;
  icon: string;
  pages: NavPage[];
}

const p = (
  slug: string,
  label: string,
  icon: string,
  phase: string,
  adminOnly = false,
): NavPage => ({
  slug,
  label,
  icon,
  phase,
  ...(adminOnly ? { adminOnly } : {}),
});

export const MAIN_NAV: NavGroup[] = [
  {
    id: "home",
    label: "Homepage",
    icon: "House",
    pages: [p("", "Homepage", "House", "15–17")],
  },
  {
    id: "local",
    label: "Localized Data",
    icon: "MapPin",
    pages: [
      p("dashboard", "Dashboard", "LayoutDashboard", "18–20"),
      p("daily-brief", "Daily Brief", "Mail", "21"),
      p(
        "forecast-discussion",
        "Forecast Discussion",
        "MessageSquareText",
        "22",
      ),
      p("aqi-pollen", "AQI & Pollen", "Flower2", "23"),
      p("mosquito-index", "Mosquito Index", "Bug", "24"),
      p("daylight-tracker", "Daylight Tracker", "Sunrise", "25"),
      p("farm-garden", "Farm & Garden Weather", "Sprout", "Upgrade Z1"),
    ],
  },
  {
    id: "community",
    label: "Community",
    icon: "Users",
    pages: [
      p("wx-games", "WX Games", "Gamepad2", "26–27"),
      p("leaderboard", "Leaderboard", "Trophy", "28"),
      p("weekly-polls", "Weekly Polls", "Vote", "29"),
    ],
  },
  {
    id: "severe",
    label: "Severe Weather",
    icon: "CloudLightning",
    pages: [
      p("sswxcon", "SSWXCon Score", "Gauge", "31"),
      p("warnings-reports", "Warnings & Reports", "Siren", "32"),
      p("warning-scorecard", "Warning Scorecard", "Target", "W1-19"),
      p("storm-card", "Storm of the Day", "Sparkles", "W3-3"),
      p("spc-probability", "SPC & Probability", "Map", "33"),
      p("mesoscale-discussions", "Mesoscale Discussions", "ScanEye", "34"),
      p("atmospheric-ingredients", "Atmospheric Ingredients", "Atom", "35"),
      p("storm-timing-index", "Storm Timing Index", "Timer", "36"),
      p("tropical-outlook", "Tropical Outlook", "Orbit", "37–38b"),
      p("hazards-droughts", "Hazards & Droughts", "ThermometerSun", "39"),
      p("flooding-outlook", "Flooding Outlook", "Waves", "40"),
      p("fire-weather", "Fire Weather", "Flame", "41"),
      p("winter-center", "Winter Center", "Snowflake", "42"),
      p("storm-systems", "Storm Systems Tracker", "Wind", "W1-4"),
      p("storm-chasing-outlook", "Storm Chasing Outlook", "Car", "43"),
      p("severe-weather-history", "Severe Weather History", "History", "44"),
    ],
  },
  {
    id: "tools",
    label: "Tools & Data",
    icon: "Radar",
    pages: [
      p("radar-model-runs", "Radar & Model Runs", "Radar", "45"),
      p("satellite-studio", "Satellite Studio", "Satellite", "Fix list 43"),
      p("newsroom", "Newsroom", "Clapperboard", "Upgrade 9.1", true),
      p("stormscope", "StormScope 3D", "Box", "Fix list 43"),
      p("earth-watch", "Earth Watch", "Globe", "B10"),
      p("river-flood-gauges", "River & Flood Gauges", "Droplets", "46"),
      p("3d-soundings", "3D Soundings", "Box", "47"),
    ],
  },
  {
    id: "specialty",
    label: "Specialty Monitoring",
    icon: "Telescope",
    pages: [
      p("star-gazing", "Star Gazing Forecast", "Star", "49"),
      p(
        "satellite-passes",
        "Space Station & Satellite Passes",
        "Orbit",
        "Upgrade Z1",
      ),
      p("astronomy", "Astronomy", "Moon", "50"),
      p("aurora-center", "Aurora Center", "Sparkles", "51"),
      p("lightning-monitoring", "Lightning Monitoring", "Zap", "52"),
    ],
  },
  {
    id: "edu",
    label: "Educational",
    icon: "GraduationCap",
    pages: [
      p("climatology", "Climatology", "ChartColumn", "54"),
      p("weather-glossary", "Weather Glossary", "BookA", "55"),
      p("free-content-library", "Free Content Library", "Library", "56"),
      p("on-this-day", "On This Day", "CalendarDays", "Final List"),
    ],
  },
  {
    id: "else",
    label: "Everything Else",
    icon: "Shapes",
    pages: [
      p("weather-patterns", "Weather Patterns", "Wind", "57"),
      p("climate-extremes", "Climate Extremes", "Thermometer", "Final List"),
      p("extras", "Extras", "FlaskConical", "58–60"),
      p("disaster-response", "Disaster Response", "HeartHandshake", "61"),
      p("donate", "Donate", "HandCoins", "Fix-It 16"),
    ],
  },
  {
    id: "account",
    label: "Account",
    icon: "CircleUser",
    pages: [
      p("profile", "My Profile", "UserRound", "62"),
      p("settings", "Account Settings", "Settings", "62b"),
      p("notifications", "Notifications", "Bell", "63"),
      p("join", "Plans & Pricing", "Crown", "64"),
      p("faq", "FAQ", "CircleHelp", "Final Fix-It"),
      p("contact", "Contact Us", "Mail", "Final Fix-It"),
      p("login", "Login / Signup", "LogIn", "08"),
      p("admin", "Admin Panel", "ShieldCheck", "11", true),
    ],
  },
];

export const SECOND_NAV: NavGroup[] = [
  {
    id: "archive",
    label: "Tornado Archive",
    icon: "Archive",
    pages: [
      p("tornado-archive", "Official Tornado Archive", "Archive", "65–66"),
    ],
  },
  {
    id: "chaselog",
    label: "Chasing Log",
    icon: "Route",
    pages: [p("chasing-log", "Storm Chasing Log", "Route", "67")],
  },
];

export const ALL_PAGES: NavPage[] = [...MAIN_NAV, ...SECOND_NAV].flatMap(
  (g) => g.pages,
);

export const href = (page: NavPage) => `/${page.slug}`;

/**
 * The public front door (review round): the best pages open to guests and to search engines,
 * each with a sign-up card, so a shared link or a search lands somewhere real.
 */
export const FRONT_DOOR = [
  "sswxcon",
  "spc-probability",
  "on-this-day",
  "weather-glossary",
  "free-content-library",
];
/** Pages anyone can open without an account (everything else asks them to sign up). */
export const GUEST_PAGES = [
  "",
  ...FRONT_DOOR,
  "disaster-response",
  "donate",
  "join",
  "login",
];

/**
 * Groups as a given viewer may see them. Signed-in members see "My Account" instead of
 * sign-in; guests see only the pages open to them plus a Sign Up entry.
 */
export function visibleNav(
  groups: NavGroup[],
  isAdmin: boolean,
  signedIn = false,
  guest = false,
  /** Admin → Designs: a new page the owner has opened is in everyone's menus. */
  designs: Record<string, string> = {},
): NavGroup[] {
  return groups
    .map((g) => ({
      ...g,
      pages: g.pages
        .filter(
          (pg) =>
            isAdmin ||
            !pg.adminOnly ||
            designs[`page-${pg.slug}`] === "everyone",
        )
        .filter(
          (pg) =>
            !guest ||
            GUEST_PAGES.includes(pg.slug) ||
            // The owner's own pages are open to everyone.
            pg.slug.startsWith("p/"),
        )
        .flatMap((pg) =>
          guest && pg.slug === "login"
            ? [
                { ...pg, label: "Log In" },
                { ...pg, slug: "signup", label: "Sign Up", icon: "UserPlus" },
              ]
            : [pg],
        )
        .map((pg) =>
          pg.slug === "login" && signedIn
            ? { ...pg, label: "My Account", icon: "UserRound" }
            : pg,
        ),
    }))
    .filter((g) => g.pages.length > 0);
}
