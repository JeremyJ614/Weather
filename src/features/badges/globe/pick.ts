import type { Badge } from "@/lib/badges";
import { SCENES, type SceneId } from "./scene";

/** What a globe needs to know about a badge. */
export type GlobeBadge = Pick<Badge, "name" | "icon" | "rarity"> & {
  auto_key?: string | null;
  scene?: string | null;
};

export const TIER_NAMES = ["common", "rare", "epic", "legendary"];
export const tierOf = (rarity: string) =>
  Math.max(0, TIER_NAMES.indexOf(rarity));

/**
 * The pictures that came with the app (`public/badges/v2`, painted by the same shader): the tier
 * and the name engraved on each. A badge that was renamed or moved to another tier is painted on
 * the device instead.
 */
export const STOCK: Record<SceneId, [tier: number, name: string]> = {
  "first-look": [0, "First Look"],
  regular: [0, "Regular"],
  explorer: [0, "Explorer"],
  "on-alert": [0, "On Alert"],
  "early-riser": [0, "Early Riser"],
  "pocket-radar": [0, "Pocket Radar"],
  "first-call": [0, "First Call"],
  "quiz-taker": [0, "Quiz Taker"],
  voice: [0, "Voice of the Crowd"],
  logbook: [0, "Logbook"],
  "week-streak": [1, "Seven-Day Streak"],
  cartographer: [1, "Cartographer"],
  "tropics-watch": [1, "Tropics Watcher"],
  "storm-scholar": [1, "Storm Scholar"],
  sharpshooter: [1, "Sharpshooter"],
  supporter: [1, "Supporter"],
  "month-streak": [2, "Thirty-Day Streak"],
  "trivia-ace": [2, "Trivia Ace"],
  "storm-chaser": [2, "Storm Chaser"],
  "tornado-witness": [2, "Tornado Witness"],
  recruiter: [2, "Recruiter"],
  "all-in": [2, "All In"],
  centurion: [2, "Centurion"],
  ironman: [3, "Season Ironman"],
  champion: [3, "Champion"],
  grandmaster: [3, "Grandmaster"],
  "road-warrior": [3, "Road Warrior"],
  "year-one": [3, "Year One"],
  founding: [3, "Founding Member"],
  ambassador: [3, "Ambassador"],
  "founders-gift": [3, "Founders Gift"],
};

/** The scene that suits each icon, for badges the owner makes. */
const BY_ICON: Record<string, SceneId> = {
  Award: "regular",
  Trophy: "champion",
  Medal: "champion",
  Star: "trivia-ace",
  Crown: "champion",
  Gem: "grandmaster",
  Sparkles: "founding",
  Zap: "month-streak",
  Flame: "week-streak",
  Tornado: "founders-gift",
  CloudLightning: "quiz-taker",
  CloudRain: "logbook",
  CloudHail: "on-alert",
  CloudSnow: "grandmaster",
  CloudSun: "first-look",
  Rainbow: "first-call",
  Snowflake: "grandmaster",
  Sun: "voice",
  Sunrise: "early-riser",
  Sunset: "all-in",
  Moon: "trivia-ace",
  MoonStar: "trivia-ace",
  Wind: "tornado-witness",
  Waves: "recruiter",
  Droplets: "recruiter",
  Thermometer: "all-in",
  Umbrella: "logbook",
  Radar: "pocket-radar",
  Satellite: "ambassador",
  Orbit: "tropics-watch",
  Telescope: "ironman",
  Binoculars: "explorer",
  Eye: "tropics-watch",
  Compass: "explorer",
  MapPinned: "cartographer",
  Route: "road-warrior",
  Car: "storm-chaser",
  Mountain: "explorer",
  Flag: "explorer",
  Footprints: "early-riser",
  Target: "sharpshooter",
  Crosshair: "sharpshooter",
  Shield: "centurion",
  BadgeCheck: "all-in",
  Infinity: "ironman",
  Hourglass: "year-one",
  CalendarCheck: "year-one",
  Lightbulb: "quiz-taker",
  BookOpen: "storm-scholar",
  GraduationCap: "storm-scholar",
  Brain: "storm-scholar",
  Vote: "voice",
  Megaphone: "on-alert",
  UserPlus: "recruiter",
  Users: "voice",
  HandHeart: "supporter",
  Heart: "supporter",
  BellRing: "on-alert",
  Smartphone: "pocket-radar",
  Rocket: "ambassador",
};

export const isScene = (x: string | null | undefined): x is SceneId =>
  !!x && Object.prototype.hasOwnProperty.call(SCENES, x);

/** Which storm a badge keeps: the owner's pick, its own, or the one that suits its icon. */
export function sceneFor(b: GlobeBadge): SceneId {
  if (isScene(b.scene)) return b.scene;
  if (isScene(b.auto_key)) return b.auto_key;
  return BY_ICON[b.icon] ?? "regular";
}

const BASE = "/badges/v2/";
/** The badge's picture that came with the app, when it still fits its name and tier. */
export function stockPicture(b: GlobeBadge, small = false) {
  const id = sceneFor(b);
  const [tier, name] = STOCK[id];
  return tier === tierOf(b.rarity) &&
    name.toLowerCase() === b.name.trim().toLowerCase()
    ? `${BASE}${id}${small ? "-s" : ""}.webp`
    : null;
}

/**
 * A badge the owner published has its finished picture in storage, under a name made from how it
 * looks (Badge workshop, upgrade 4.3). That name is its `auto_key`: `own-` and eleven characters.
 */
export function ownKey(b: GlobeBadge, color: string) {
  const text = [sceneFor(b), tierOf(b.rarity), b.name.trim(), color].join("|");
  let [h, k] = [0x811c9dc5, 0x9e3779b9];
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h = Math.imul(h ^ c, 0x01000193);
    k = Math.imul(k ^ c, 0x85ebca6b) ^ (k >>> 13);
  }
  const part = (x: number) => (x >>> 0).toString(36).padStart(7, "0").slice(-7);
  return `own-${part(h)}${part(k)}`;
}
const SHELF = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/badges/`;
const isOwn = (b: GlobeBadge) => !!b.auto_key?.startsWith("own-");

/** The picture of its scene that came with the app; the last one that can always be shown. */
export const scenePicture = (b: GlobeBadge, small = false) =>
  `${BASE}${sceneFor(b)}${small ? "-s" : ""}.webp`;
/** The nearest picture there is, to look at until the badge's own is painted. */
export const nearPicture = (b: GlobeBadge, small = false) =>
  isOwn(b)
    ? `${SHELF}${b.auto_key}${small ? "-s" : ""}.webp`
    : scenePicture(b, small);
