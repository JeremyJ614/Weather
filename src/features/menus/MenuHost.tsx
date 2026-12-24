"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useIsImmersive } from "@/lib/immersive";
import { visibleNav, type NavGroup } from "@/lib/nav/registry";
import { resolvePlacements } from "@/lib/nav/spots";
import { quickGroups } from "@/lib/nav/quick";
import { KEYS } from "@/lib/prefs-keys";
import { useDesigns } from "@/features/designs/Designs";
import { useViewer } from "@/features/account/useViewer";
import { countOpen, likely } from "./often";
import { MENU_STYLES, pickMenus } from "./styles";

const KEY = "sswx-menus";
/** The SSWX section: listed only for SSWX Members and Recruits (owner, 2026-11-13). */
const SSWX_GROUP: NavGroup = {
  id: "sswx",
  label: "SSWX",
  icon: "ShieldCheck",
  pages: [
    ["", "SSWX Section", "ShieldCheck"],
    ["/roster", "Active Roster", "Users"],
    ["/onboarding", "Onboarding Process", "Route"],
    ["/applications", "Application Center", "ClipboardList"],
  ].map(([p, label, icon]) => ({ slug: "sswx" + p, label, icon, phase: "S" })),
};
const SHOWCASE_GROUP: NavGroup = {
  id: "showcase",
  label: "Showcase",
  icon: "Sparkles",
  pages: [
    {
      slug: "?showcase",
      label: "Replay the showcase",
      icon: "Sparkles",
      phase: "62c",
    },
  ],
};
const subscribe = (cb: () => void) => {
  addEventListener("storage", cb);
  return () => removeEventListener("storage", cb);
};
const read = () => {
  try {
    return localStorage.getItem(KEY) ?? "";
  } catch {
    return "";
  }
};
const readQuick = () => {
  try {
    return localStorage.getItem(KEYS.quick) ?? "";
  } catch {
    return "";
  }
};

/** Renders the user's main and second menus with non-overlapping placements. */
export function MenuHost({
  defaults,
  main: mainGroups,
  second: secondGroups,
}: {
  defaults: { main: string; second: string };
  /** The menus after the owner's arrangement (admin → Menu editor). */
  main: NavGroup[];
  second: NavGroup[];
}) {
  const raw = useSyncExternalStore(subscribe, read, () => "");
  const quickRaw = useSyncExternalStore(subscribe, readQuick, () => "");
  const immersive = useIsImmersive();
  // Plans and sign up keep the bottom of the screen for the price summary (W8-7); the header's
  // logo still leads home.
  const path = usePathname() ?? "";
  const checkout = /^\/(join|signup)(\/|$)/.test(path);
  const slug = path.split("/")[1] ?? "";
  let saved: { main?: string; second?: string } = {};
  try {
    saved = raw ? JSON.parse(raw) : {};
  } catch {}
  const { main, second } = pickMenus(saved, defaults);
  const M = MENU_STYLES[main];
  const S = MENU_STYLES[second];
  const { main: mp, second: sp } = resolvePlacements(
    M.placements,
    S.placements,
  );
  const bar = [mp, sp].some((p) => p.id === "bottom-bar");
  const topLeft = [mp, sp].some((p) => p.id.startsWith("top-left"));
  const topRight = [mp, sp].some((p) => p.id.startsWith("top-right"));
  const lowLeft = [mp, sp].some((p) => p.id === "bottom-left");
  useEffect(() => {
    // Pages keep their last lines clear of a full-width bottom bar.
    const root = document.documentElement;
    if (bar) root.dataset.bottomBar = "";
    else delete root.dataset.bottomBar;
    // The header's logo takes whichever top corner no menu uses.
    if (topLeft) root.dataset.logoSide = "right";
    else delete root.dataset.logoSide;
    // The header's place leaves a top-right menu its corner (HeaderLocation).
    if (topRight) root.dataset.topRight = "";
    else delete root.dataset.topRight;
    // New badges come up in the lower left corner, above a menu button that sits there.
    if (lowLeft) root.dataset.lowLeft = "";
    else delete root.dataset.lowLeft;
  }, [bar, topLeft, topRight, lowLeft]);
  // Admin-only pages are listed only for admins; the pages themselves check on the server.
  const { isAdmin, signedIn, adminShortcuts, pending, locked, roles } =
    useViewer();
  const [adminGroup, setAdminGroup] = useState<NavGroup | null>(null);
  useEffect(() => {
    if (!adminShortcuts) return;
    let on = true;
    import("./adminGroup")
      .then((m) => on && setAdminGroup(m.ADMIN_GROUP))
      .catch(() => {});
    return () => {
      on = false;
    };
  }, [adminShortcuts]);
  const guest = !signedIn && !pending;
  const designs = useDesigns();
  let picks: string[] = [];
  try {
    picks = quickRaw ? JSON.parse(quickRaw) : [];
  } catch {}
  // The Quick Menu: its two fixed pages, the owner's groups, then the member's pins (Account Settings).
  const seconds = guest
    ? visibleNav(secondGroups, isAdmin, signedIn, guest, designs)
    : quickGroups(
        visibleNav(secondGroups, isAdmin, signedIn, guest, designs),
        Array.isArray(picks) ? picks : [],
        { isAdmin, locked: locked ?? [] },
      );
  // Preload the pages this member is likeliest to open next once the phone is idle on Wi-Fi
  // (never on cellular or data saver, nor where the browser can't say), so they open almost at once.
  const router = useRouter();
  useEffect(() => {
    if (signedIn) countOpen(slug);
  }, [signedIn, slug]);
  const quickSlugs = guest
    ? ""
    : seconds
        .flatMap((g) => g.pages)
        .map((p) => p.slug)
        .join(" ");
  const opened = useRef(slug);
  useEffect(() => {
    const c = (
      navigator as Navigator & {
        connection?: { type?: string; saveData?: boolean };
      }
    ).connection;
    if (
      !quickSlugs ||
      !c ||
      c.saveData ||
      !/^(wifi|ethernet)$/.test(c.type ?? "")
    )
      return;
    const go = () =>
      likely(quickSlugs.split(" "), opened.current).forEach((x) =>
        router.prefetch(`/${x}`),
      );
    const t = setTimeout(
      () => ("requestIdleCallback" in window ? requestIdleCallback(go) : go()),
      4000,
    );
    return () => clearTimeout(t);
  }, [quickSlugs, router]);
  // Guests can replay the showcase from the second menu.
  if (guest) seconds.push(SHOWCASE_GROUP);
  // The owner's switchable Admin shortcuts group (admin → Overview).
  if (adminShortcuts && adminGroup) seconds.push(adminGroup);
  if (immersive || checkout) return null;
  const mains = visibleNav(mainGroups, isAdmin, signedIn, guest, designs);
  if (roles?.includes("member") || roles?.includes("recruit"))
    mains.push(SSWX_GROUP);
  return (
    <>
      <M.Component groups={mains} placement={mp} role="main" />
      <S.Component groups={seconds} placement={sp} role="second" all={mains} />
    </>
  );
}
