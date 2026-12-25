"use client";

import dynamic from "next/dynamic";
import { useSyncExternalStore } from "react";

const AdminBar = dynamic(() => import("./AdminBar").then((m) => m.AdminBar), {
  ssr: false,
});

const PHONE = "(max-width: 640px)";
const watch = (tell: () => void) => {
  const m = matchMedia(PHONE);
  m.addEventListener("change", tell);
  return () => m.removeEventListener("change", tell);
};

/** The admin's tabs load after the page does, and only where they show: on a phone. */
export function Bar() {
  const phone = useSyncExternalStore(
    watch,
    () => matchMedia(PHONE).matches,
    () => false,
  );
  return phone ? <AdminBar /> : null;
}
