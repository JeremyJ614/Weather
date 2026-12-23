"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { showcaseDue } from "@/features/guide/due";
import { useViewer } from "./useViewer";
import { LANDING } from "@/lib/nav/landing";
import type { GateCard } from "./GateCard";

const SEEN = "sswx-gate-seen";
const QUIET = /^\/(login|signup|welcome|auth|join|privacy|donate)(\/|$)/;

/**
 * A guest's first visit (after the intro) and any members' page they ask for open this:
 * Sign Up or Log In, or skip to the Homepage.
 */
export function GuestGate() {
  const { signedIn, pending } = useViewer();
  const path = usePathname();
  const want = useSearchParams().get("join");
  const router = useRouter();
  // The card comes with its own code when it is due; if that can't load, the page just goes on.
  const [Card, setCard] = useState<typeof GateCard | null>(null);

  useEffect(() => {
    // Landing pages carry their own sign-up card; a members' page asked for still gates.
    if (
      pending ||
      signedIn ||
      QUIET.test(path) ||
      (!want && LANDING.test(path))
    )
      return;
    let first = false;
    try {
      first = !localStorage.getItem(SEEN);
    } catch {}
    if (!want && !first) return;
    let live = true;
    let timer: ReturnType<typeof setInterval> | undefined;
    // Wait for the launch intro, then the guest showcase, to finish before showing.
    const html = document.documentElement;
    const show = () => {
      // A members' page's teaser carries its own way in (W8-2).
      if (document.querySelector("[data-teaser]")) return true;
      if (
        html.dataset.intro ||
        document.getElementById("launch-intro") ||
        html.dataset.guide ||
        (!want && showcaseDue())
      )
        return false;
      import("./GateCard")
        .then((m) => live && setCard(() => m.GateCard))
        .catch(() => {});
      return true;
    };
    if (!show()) timer = setInterval(() => show() && clearInterval(timer), 250);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [pending, signedIn, path, want]);

  if (!Card) return null;
  const close = (to?: string) => {
    try {
      localStorage.setItem(SEEN, "1");
    } catch {}
    setCard(null);
    if (to) router.push(to);
    else if (want) router.replace("/");
  };
  return <Card want={want} close={close} />;
}
