import dynamic from "next/dynamic";
import { BOTTOM_BAR, type Placement } from "@/lib/nav/spots";
import type { MenuProps, MenuStyle } from "./types";

/* Each style's code loads only when someone has chosen it. */
const lazy = (load: () => Promise<(p: MenuProps) => React.ReactNode>) =>
  dynamic(load, { ssr: false });

const TOP: Placement[] = [
  { id: "top-right", zones: ["top-right"] },
  { id: "top-left", zones: ["top-left"] },
];
const BAR: Placement[] = [{ id: "bottom-bar", zones: BOTTOM_BAR }];
const FLOAT_CENTER: Placement[] = [
  { id: "bottom-center", zones: ["bottom-center"] },
  { id: "bottom-right", zones: ["bottom-right"] },
  { id: "bottom-left", zones: ["bottom-left"] },
];
const FLOAT_RIGHT: Placement[] = [
  FLOAT_CENTER[1],
  FLOAT_CENTER[2],
  FLOAT_CENTER[0],
];

/** For a menu that opens to one side: never the middle. */
const CORNERS: Placement[] = FLOAT_RIGHT.slice(0, 2);

const FLOAT_LEFT: Placement[] = [
  FLOAT_CENTER[2],
  FLOAT_CENTER[1],
  FLOAT_CENTER[0],
];
const SEARCH: Placement[] = [TOP[1], TOP[0], FLOAT_LEFT[0], FLOAT_RIGHT[0]];
// The dock is a short centered bar; beside another bottom menu it rides above it.
const DOCK: Placement[] = [{ id: "bottom-bar", zones: ["bottom-center"] }];

const EDGE: Placement[] = [
  { id: "right-edge", zones: ["right"] },
  { id: "left-edge", zones: ["left"] },
];
const EDGE_LEFT: Placement[] = [EDGE[1], EDGE[0]];
// A pill wider than the round buttons: never centered, where it would sit off center.
const PILL: Placement[] = [FLOAT_CENTER[1], FLOAT_CENTER[2]];

const S = (
  id: string,
  name: string,
  placements: Placement[],
  Component: MenuStyle["Component"],
): MenuStyle => ({ id, name, placements, Component });

export const MENU_STYLES: Record<string, MenuStyle> = {
  orbs: S(
    "orbs",
    "Orb Constellation",
    FLOAT_CENTER,
    lazy(() => import("./OrbConstellation").then((m) => m.OrbConstellation)),
  ),
  diamonds: S(
    "diamonds",
    "Storm Diamonds",
    CORNERS,
    lazy(() => import("./Diamonds").then((m) => m.Diamonds)),
  ),
  orbstack: S(
    "orbstack",
    "Orb Stack",
    FLOAT_RIGHT,
    lazy(() => import("./OrbStack").then((m) => m.OrbStack)),
  ),
  liquid: S(
    "liquid",
    "Liquid Metal",
    FLOAT_CENTER,
    lazy(() => import("./LiquidMetal").then((m) => m.LiquidMetal)),
  ),
  kinetic: S(
    "kinetic",
    "Kinetic Type",
    PILL,
    lazy(() => import("./KineticType").then((m) => m.KineticType)),
  ),
  jelly: S(
    "jelly",
    "Jelly Drawer",
    EDGE_LEFT,
    lazy(() => import("./JellyDrawer").then((m) => m.JellyDrawer)),
  ),
  switcher: S(
    "switcher",
    "Switcher",
    FLOAT_CENTER,
    lazy(() => import("./Switcher").then((m) => m.Switcher)),
  ),
  keycaps: S(
    "keycaps",
    "Keycaps",
    FLOAT_RIGHT,
    lazy(() => import("./Keycaps").then((m) => m.Keycaps)),
  ),
  hive: S(
    "hive",
    "Hive",
    FLOAT_CENTER,
    lazy(() => import("./Hive").then((m) => m.Hive)),
  ),
  orbit: S(
    "orbit",
    "Orbit",
    TOP,
    lazy(() => import("./Orbit").then((m) => m.Orbit)),
  ),
  shutter: S(
    "shutter",
    "Shutter",
    TOP,
    lazy(() => import("./Shutter").then((m) => m.Shutter)),
  ),
  ribbon: S(
    "ribbon",
    "Ribbon Fold",
    TOP,
    lazy(() => import("./RibbonFold").then((m) => m.RibbonFold)),
  ),
  island: S(
    "island",
    "Island",
    FLOAT_CENTER,
    lazy(() => import("./Island").then((m) => m.Island)),
  ),
  rotary: S(
    "rotary",
    "Rotary",
    FLOAT_RIGHT,
    lazy(() => import("./Rotary").then((m) => m.Rotary)),
  ),
  sweep: S(
    "sweep",
    "Corner Sweep",
    TOP,
    lazy(() => import("./CornerSweep").then((m) => m.CornerSweep)),
  ),
  plates: S(
    "plates",
    "Radial Plates",
    FLOAT_CENTER,
    lazy(() => import("./RadialPlates").then((m) => m.RadialPlates)),
  ),
  ledger: S(
    "ledger",
    "Glass Ledger",
    FLOAT_CENTER,
    lazy(() => import("./GlassLedger").then((m) => m.GlassLedger)),
  ),
  spotlight: S(
    "spotlight",
    "Mega Spotlight",
    TOP,
    lazy(() => import("./MegaSpotlight").then((m) => m.MegaSpotlight)),
  ),
  bentoboard: S(
    "bentoboard",
    "Bento Board",
    TOP,
    lazy(() => import("./BentoBoard").then((m) => m.BentoBoard)),
  ),
  tabsheet: S(
    "tabsheet",
    "Tab Bar + Sheet",
    BAR,
    lazy(() => import("./TabSheet").then((m) => m.TabSheet)),
  ),
  living: S(
    "living",
    "Living Icons",
    BAR,
    lazy(() => import("./LivingTabs").then((m) => m.LivingTabs)),
  ),
  scrolltabs: S(
    "scrolltabs",
    "Swipe Tabs",
    TOP,
    lazy(() => import("./SwipeTabs").then((m) => m.SwipeTabs)),
  ),
  vortex: S(
    "vortex",
    "StormSync Vortex",
    FLOAT_CENTER,
    lazy(() => import("./Vortex").then((m) => m.Vortex)),
  ),
  dial: S(
    "dial",
    "Speed Dial",
    FLOAT_RIGHT,
    lazy(() => import("./SpeedDial").then((m) => m.SpeedDial)),
  ),
  flick: S(
    "flick",
    "Flick Menu",
    FLOAT_RIGHT,
    lazy(() => import("./Flick").then((m) => m.Flick)),
  ),
  capsule: S(
    "capsule",
    "Quick Capsule",
    FLOAT_RIGHT,
    lazy(() => import("./QuickCapsule").then((m) => m.QuickCapsule)),
  ),
  peek: S(
    "peek",
    "Edge Peek",
    EDGE,
    lazy(() => import("./EdgePeek").then((m) => m.EdgePeek)),
  ),
  wallet: S(
    "wallet",
    "Wallet Stack",
    TOP,
    lazy(() => import("./WalletStack").then((m) => m.WalletStack)),
  ),
  iris: S(
    "iris",
    "Iris",
    TOP,
    lazy(() => import("./Iris").then((m) => m.Iris)),
  ),
  palette: S(
    "palette",
    "Command Palette",
    SEARCH,
    lazy(() => import("./CommandPalette").then((m) => m.CommandPalette)),
  ),
  dock: S(
    "dock",
    "Magnify Dock",
    DOCK,
    lazy(() => import("./MagnifyDock").then((m) => m.MagnifyDock)),
  ),
  deck: S(
    "deck",
    "Flip Deck",
    FLOAT_LEFT,
    lazy(() => import("./FlipDeck").then((m) => m.FlipDeck)),
  ),
  ripple: S(
    "ripple",
    "Ripple Grid",
    FLOAT_RIGHT,
    lazy(() => import("./RippleGrid").then((m) => m.RippleGrid)),
  ),
  rail: S(
    "rail",
    "Rail to Drawer",
    EDGE_LEFT,
    lazy(() => import("./Rail").then((m) => m.Rail)),
  ),
  finder: S(
    "finder",
    "Filter Sidebar",
    EDGE_LEFT,
    lazy(() => import("./Finder").then((m) => m.Finder)),
  ),
};

/** The owner's offered lists (docs/04-DECISIONS.md), limited to styles already built. */

export { DEFAULT_MENUS, OFFERED, pickMenus } from "./catalog";
