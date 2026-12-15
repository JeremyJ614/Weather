"use client";

import {
  createContext,
  createElement,
  useContext,
  type ReactNode,
} from "react";
import { SITE_DEFAULT, type SiteFx } from "@/lib/warnfx";
import type { LiveId } from "@/lib/fx/live";

/**
 * The owner's motion settings (warning glow and the live components), read on the server by the
 * root layout and handed down here, so no page fetches them. Only the owner changes them, in admin.
 */
const Ctx = createContext<SiteFx>(SITE_DEFAULT);

export function SiteFxProvider({
  value,
  children,
}: {
  value: SiteFx;
  children: ReactNode;
}) {
  return createElement(Ctx.Provider, { value }, children);
}

export const useSiteFx = (): SiteFx => useContext(Ctx);

/** Whether one live component is on (the owner's switch; on unless switched off). */
export const useLive = (id: LiveId): boolean => useContext(Ctx).live[id];
