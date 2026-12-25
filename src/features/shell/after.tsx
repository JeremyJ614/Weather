"use client";

import { Suspense, useEffect, type ComponentProps } from "react";
import { usePathname, useRouter } from "next/navigation";
import { BadgeNews } from "@/features/badges/news/BadgeNews";
import { GuestGate } from "@/features/account/GuestGate";
import { PrefsSync } from "@/features/account/PrefsSync";
import { useViewer } from "@/features/account/useViewer";
import { GuideHost } from "@/features/guide/GuideHost";
import { MenuHost } from "@/features/menus/MenuHost";
import { FollowPing } from "@/features/notify/FollowPing";
import { Notices } from "@/features/notify/Notices";
import { SnapshotKeeper } from "@/features/offline/SnapshotKeeper";
import { useDesign } from "@/features/designs/Designs";
import { RealSky } from "@/features/sky/RealSky";
import { catchPickers } from "@/features/wheels/catch";
import dynamic from "next/dynamic";
import { litEdges } from "./edge";
import { warmOnPress } from "./press";
import { restOffScreen } from "./rest";
import { watchAnswers } from "@/lib/client/answers";

// Admin code: it loads only for the owner, and only while they view the app as a member.
const ViewAsBar = dynamic(
  () => import("@/components/ops/ViewAsBar").then((m) => m.ViewAsBar),
  { ssr: false },
);

export type AfterProps = ComponentProps<typeof MenuHost>;

/** The parts that follow the owner's designs, so they sit inside their provider. */
export function Dressed() {
  const lit = useDesign("lit-edges") === "on";
  const wheels = useDesign("date-wheels") === "on";
  // The admin's dense forms keep the plain dropdowns.
  const admin = usePathname().startsWith("/admin");
  const selects = useDesign("select-wheel") === "on" && !admin;
  useEffect(() => (lit ? litEdges() : undefined), [lit]);
  useEffect(() => (wheels ? catchPickers() : undefined), [wheels]);
  useEffect(() => {
    if (!selects) return;
    let on = true;
    let end: (() => void) | undefined;
    void import("@/features/wheels/select")
      .then((m) => {
        if (on) end = m.selectWheels();
      })
      .catch(() => {});
    return () => {
      on = false;
      end?.();
    };
  }, [selects]);
  return (
    <>
      <RealSky />
      <BadgeNews />
    </>
  );
}

/** The parts of the shell a page doesn't need to start: menus, the guest gate, the guide, notices and sync. */
export function After(p: AfterProps) {
  const { lens } = useViewer();
  const router = useRouter();
  useEffect(() => restOffScreen(), []);
  useEffect(() => {
    watchAnswers();
    // The "isn't answering" card has to be on the phone before the signal goes.
    const t = setTimeout(
      () => void import("@/features/down/DownCard").catch(() => {}),
      6000,
    );
    return () => clearTimeout(t);
  }, []);
  useEffect(() => warmOnPress((to) => router.prefetch(to)), [router]);
  return (
    <>
      <FollowPing />
      {lens && <ViewAsBar />}
      <Suspense>
        <GuestGate />
        <GuideHost menus={p.defaults} />
      </Suspense>
      <Notices />
      <PrefsSync />
      {/* The offline page's forecast and alerts: production only, where the service worker runs. */}
      {process.env.NODE_ENV === "production" && <SnapshotKeeper />}
      <MenuHost {...p} />
    </>
  );
}
